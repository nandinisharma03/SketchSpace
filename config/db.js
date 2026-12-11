const mongoose = require('mongoose');
const dns = require('dns');

// Some networks block the DNS SRV lookups that mongodb+srv:// needs.
// If you see "querySrv ECONNREFUSED", set DNS_SERVERS=8.8.8.8,1.1.1.1 in .env
if (process.env.DNS_SERVERS) {
  dns.setServers(process.env.DNS_SERVERS.split(',').map((s) => s.trim()).filter(Boolean));
}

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
