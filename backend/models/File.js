const mongoose = require('mongoose');

const fileSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  filename: { type: String, required: true },
  originalName: { type: String, required: true },
  iv: { type: String, required: true },
  secretKey: { type: String, required: true },
  size: { type: Number, default: 0 },
  mimetype: { type: String, default: 'application/octet-stream' },
}, { timestamps: true });

module.exports = mongoose.model('File', fileSchema);
