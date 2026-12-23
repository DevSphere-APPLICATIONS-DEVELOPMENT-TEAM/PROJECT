const Conversation = require('../models/Conversation');
const User = require('../models/User');

const getInbox = async (req, res) => {
  try {
    const conversations = await Conversation.find({ participants: req.user.id })
      .populate('participants', 'name profilePicture')
      .populate('rideId', 'pickup destination departureDate departureTime')
      .sort({ updatedAt: -1 });
    res.status(200).json({ currentUserId: String(req.user.id), conversations });
  } catch (error) { res.status(500).json({ message: error.message }); }
};

const getOrCreateConversation = async (req, res) => {
  try {
    const { userId, rideId } = req.body;
    if (!userId || String(userId) === String(req.user.id)) return res.status(400).json({ message: 'Choose another user to message.' });
    const recipient = await User.findById(userId).select('_id');
    if (!recipient) return res.status(404).json({ message: 'User not found.' });
    let conversation = await Conversation.findOne({ participants: { $all: [req.user.id, userId], $size: 2 }, rideId: rideId || null });
    if (!conversation) conversation = await Conversation.create({ participants: [req.user.id, userId], rideId: rideId || null, messages: [] });
    res.status(200).json({ currentUserId: String(req.user.id), conversation });
  } catch (error) { res.status(500).json({ message: error.message }); }
};

const getMessages = async (req, res) => {
  try {
    const conversation = await Conversation.findOne({ _id: req.params.id, participants: req.user.id })
      .populate('participants', 'name profilePicture')
      .populate('messages.senderId', 'name');
    if (!conversation) return res.status(404).json({ message: 'Conversation not found.' });
    await Conversation.updateOne({ _id: conversation._id, 'messages.senderId': { $ne: req.user.id } }, { $set: { 'messages.$[message].readAt': new Date() } }, { arrayFilters: [{ 'message.senderId': { $ne: req.user.id }, 'message.readAt': null }] });
    res.status(200).json({ currentUserId: String(req.user.id), conversation });
  } catch (error) { res.status(500).json({ message: error.message }); }
};

const sendMessage = async (req, res) => {
  try {
    const text = String(req.body.text || '').trim();
    if (!text || text.length > 2000) return res.status(400).json({ message: 'Message must be between 1 and 2000 characters.' });
    const conversation = await Conversation.findOneAndUpdate(
      { _id: req.params.id, participants: req.user.id },
      { $push: { messages: { senderId: req.user.id, text } }, $set: { updatedAt: new Date() } },
      { new: true }
    ).populate('messages.senderId', 'name');
    if (!conversation) return res.status(404).json({ message: 'Conversation not found.' });
    res.status(201).json({ conversation });
  } catch (error) { res.status(500).json({ message: error.message }); }
};

module.exports = { getInbox, getOrCreateConversation, getMessages, sendMessage };
