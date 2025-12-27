const mongoose = require('mongoose');

const walletSchema = new mongoose.Schema({
  balance: { type: Number, required: true, default: 0 },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Wallet', walletSchema);
