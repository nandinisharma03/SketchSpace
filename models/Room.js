const mongoose = require('mongoose');

const segmentSchema = new mongoose.Schema(
  {
    strokeId: String,
    x0: Number, y0: Number, x1: Number, y1: Number,
    color: String,
    size: Number,
    userId: String, // socket id at draw-time, used for per-user undo
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    id: String,
    userId: String,
    name: String,
    text: String,
    at: Number,
  },
  { _id: false }
);

const memberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['owner', 'editor', 'viewer'], default: 'editor' },
  },
  { _id: false }
);

const roomSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, index: true },
    name: { type: String, default: 'Untitled board' },
    segments: { type: [segmentSchema], default: [] },
    members: { type: [memberSchema], default: [] },
    messages: { type: [messageSchema], default: [] }, // last 100 chat messages
  },
  { timestamps: true }
);

module.exports = mongoose.model('Room', roomSchema);
