// src/controllers/walletController.js
const Wallet = require('../models/Wallet');
const { transferFunds } = require('../services/transferService');

/**
 * Create wallet with initial balance 0
 */
async function createWallet(req, res) {
  try {
    const w = new Wallet();
    await w.save();
    return res.status(201).json({ walletId: w._id.toString() });
  } catch (err) {
    console.error('createWallet error', err);
    return res.status(500).json({ error: 'failed to create wallet' });
  }
}

/**
 * Get wallet by id
 */
async function getWallet(req, res) {
  try {
    const w = await Wallet.findById(req.params.id);
    if (!w) return res.status(404).json({ error: 'not found' });
    return res.json({ walletId: w._id.toString(), balance: w.balance });
  } catch (err) {
    console.error('getWallet error', err);
    return res.status(500).json({ error: err.message });
  }
}

/**
 * Deposit amount into wallet
 * Body: { amount: Number }
 */
async function deposit(req, res) {
  try {
    const { amount } = req.body;
    if (typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ error: 'invalid amount' });
    }

    const w = await Wallet.findByIdAndUpdate(
      req.params.id,
      { $inc: { balance: amount } },
      { new: true }
    );

    if (!w) return res.status(404).json({ error: 'wallet not found' });
    return res.json({ walletId: w._id.toString(), balance: w.balance });
  } catch (err) {
    console.error('deposit error', err);
    return res.status(500).json({ error: 'deposit failed' });
  }
}

/**
 * Withdraw amount from wallet (atomic, fails if insufficient funds)
 * Body: { amount: Number }
 */
async function withdraw(req, res) {
  try {
    const { amount } = req.body;
    if (typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ error: 'invalid amount' });
    }

    // conditional update: only decrement if balance >= amount
    const w = await Wallet.findOneAndUpdate(
      { _id: req.params.id, balance: { $gte: amount } },
      { $inc: { balance: -amount } },
      { new: true }
    );

    if (!w) {
      // could be not found or insufficient funds — check which
      const exists = await Wallet.findById(req.params.id);
      if (!exists) return res.status(404).json({ error: 'wallet not found' });
      return res.status(400).json({ error: 'insufficient funds' });
    }

    return res.json({ walletId: w._id.toString(), balance: w.balance });
  } catch (err) {
    console.error('withdraw error', err);
    return res.status(500).json({ error: 'withdraw failed' });
  }
}

/**
 * Transfer handler — uses transferService
 * Body: { from, to, amount }
 */
async function transfer(req, res) {
  try {
    const { from, to, amount } = req.body;
    // convert numeric amounts if needed
    const numericAmount = typeof amount === 'string' ? Number(amount) : amount;

    const result = await transferFunds({ fromId: from, toId: to, amount: numericAmount });
    return res.json({ status: 'ok', transfer: result });
  } catch (err) {
    console.error('transfer error', err);
    // Map codes to HTTP responses
    if (err.code === 'FROM_NOT_FOUND') return res.status(404).json({ error: 'source wallet not found' });
    if (err.code === 'TO_NOT_FOUND') return res.status(404).json({ error: 'destination wallet not found' });
    if (err.code === 'INSUFFICIENT_FUNDS') return res.status(400).json({ error: 'insufficient funds' });
    if (err.code === 'INVALID_AMOUNT' || err.code === 'INVALID_ARGS' || err.code === 'SAME_WALLET') {
      return res.status(400).json({ error: err.message });
    }
    return res.status(500).json({ error: 'transfer failed', detail: err.message });
  }
}

module.exports = { createWallet, getWallet, deposit, withdraw, transfer };
