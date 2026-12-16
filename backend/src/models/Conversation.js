const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, trim: true, maxlength: 2000 },
  createdAt: { type: Date, default: Date.now },
  readAt: { type: Date, default: null },
});

const conversationSchema = new mongoose.Schema({
  participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
  rideId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', default: null },
  messages: [messageSchema],
}, { timestamps: true });

conversationSchema.index({ participants: 1, rideId: 1 });
module.exports = mongoose.model('Conversation', conversationSchema);
