require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const { connectDB } = require('./src/utils/db');
const walletRoutes = require('./src/routes/walletRoutes');

const app = express();
app.use(bodyParser.json());

app.use('/wallet', walletRoutes);

app.get('/', (req, res) => res.send('Wallet service up'));

const PORT = process.env.PORT || 3000;

(async () => {
  try {
    await connectDB(process.env.MONGO_URI);
    app.listen(PORT, () => console.log(`Server listening on ${PORT}`));
  } catch (err) {
    console.error('Failed to start server', err);
    process.exit(1);
  }
})();
