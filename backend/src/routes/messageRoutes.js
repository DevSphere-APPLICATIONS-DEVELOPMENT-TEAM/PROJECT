const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { getInbox, getOrCreateConversation, getMessages, sendMessage } = require('../controllers/messageController');

const router = express.Router();
router.use(authMiddleware);
router.get('/', getInbox);
router.post('/conversations', getOrCreateConversation);
router.get('/:id', getMessages);
router.post('/:id', sendMessage);

module.exports = router;
