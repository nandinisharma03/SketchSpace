const mongoose = require('mongoose');

require('dns').setServers(['8.8.8.8', '1.1.1.1']); // some networks block SRV lookups; use public DNS

async function connectDB() {
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI missing. Copy .env.example to .env and fill it in.');
    process.exit(1);
  }
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('MongoDB connected');
  } catch (err) {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  }
}

module.exports = connectDB;
