// src/routes/walletRoutes.js
const express = require('express');
const router = express.Router();
const {
  createWallet,
  getWallet,
  deposit,
  withdraw,
  transfer
} = require('../controllers/walletController');

router.post('/', createWallet);
router.get('/:id', getWallet);

// deposit and withdraw
router.post('/:id/deposit', deposit);
router.post('/:id/withdraw', withdraw);

// transfer (body: { from, to, amount })
router.post('/transfer', transfer);

module.exports = router;
