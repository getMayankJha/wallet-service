// src/services/transferService.js
const mongoose = require('mongoose');
const Wallet = require('../models/Wallet');

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Runs `fn(session)` inside a transaction with retry on transient errors/write conflicts.
 * fn should perform DB ops using the provided session.
 */
async function runTransactionWithRetry(fn, maxRetries = 5) {
  const conn = mongoose.connection;
  const session = await conn.startSession();
  const transactionOptions = {
    readPreference: 'primary',
    readConcern: { level: 'local' },
    writeConcern: { w: 'majority' }
  };

  try {
    let attempt = 0;
    while (attempt < maxRetries) {
      attempt++;
      try {
        let result;
        await session.withTransaction(async () => {
          result = await fn(session);
        }, transactionOptions);
        return result;
      } catch (err) {
        const isTransient = err?.hasErrorLabel && (
          err.hasErrorLabel('TransientTransactionError') ||
          err.hasErrorLabel('UnknownTransactionCommitResult') ||
          err.hasErrorLabel('WriteConflict')
        );
        if (!isTransient || attempt >= maxRetries) {
          // rethrow final error
          throw err;
        }
        // backoff then retry
        await sleep(50 * Math.pow(2, attempt));
      }
    }
    throw new Error('Exceeded transaction retry limit');
  } finally {
    await session.endSession();
  }
}

/**
 * transferFunds: atomically move `amount` from `fromId` to `toId`.
 * Returns { from: { id, balance }, to: { id, balance } } on success.
 *
 * Throws with .code set for programmatic checks:
 *  - 'FROM_NOT_FOUND'
 *  - 'TO_NOT_FOUND'
 *  - 'INSUFFICIENT_FUNDS'
 */
async function transferFunds({ fromId, toId, amount }) {
  if (!fromId || !toId) {
    const e = new Error('invalid_args');
    e.code = 'INVALID_ARGS';
    throw e;
  }
  if (fromId === toId) {
    const e = new Error('from_to_same');
    e.code = 'SAME_WALLET';
    throw e;
  }
  if (typeof amount !== 'number' || amount <= 0) {
    const e = new Error('invalid_amount');
    e.code = 'INVALID_AMOUNT';
    throw e;
  }

  return runTransactionWithRetry(async (session) => {
    // 1) Conditional debit (atomic) — this prevents overdraft / double-spend
    const debitRes = await Wallet.updateOne(
      { _id: fromId, balance: { $gte: amount } },
      { $inc: { balance: -amount } },
      { session }
    );

    if (debitRes.matchedCount === 0) {
      // Could be from not found or insufficient funds. Check which.
      const fromExists = await Wallet.findById(fromId).session(session);
      if (!fromExists) {
        const e = new Error('from_not_found');
        e.code = 'FROM_NOT_FOUND';
        throw e;
      } else {
        const e = new Error('insufficient_funds');
        e.code = 'INSUFFICIENT_FUNDS';
        throw e;
      }
    }

    // 2) Credit destination
    const creditRes = await Wallet.updateOne(
      { _id: toId },
      { $inc: { balance: amount } },
      { session }
    );

    if (creditRes.matchedCount === 0) {
      // destination doesn't exist — abort by throwing (transaction will roll back debit)
      const e = new Error('to_not_found');
      e.code = 'TO_NOT_FOUND';
      throw e;
    }

    // 3) Return updated balances (read within the same session to get the transactional view)
    const [fromW, toW] = await Promise.all([
      Wallet.findById(fromId).session(session),
      Wallet.findById(toId).session(session)
    ]);

    return {
      from: { id: fromW._id.toString(), balance: fromW.balance },
      to: { id: toW._id.toString(), balance: toW.balance }
    };
  });
}

module.exports = { transferFunds };
