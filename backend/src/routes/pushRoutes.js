const express = require('express');
const router = express.Router();

const authMiddleware = require('../middleware/authMiddleware');
const PushSubscription = require('../models/PushSubscription');
const { getPublicKey } = require('../services/pushService');

router.get('/public-key', authMiddleware, (req, res) => {
  const publicKey = getPublicKey();
  if (!publicKey) return res.status(503).json({ message: 'Booking alerts are not set up on the server yet.' });
  return res.status(200).json({ publicKey });
});

router.post('/subscribe', authMiddleware, async (req, res) => {
  try {
    const { endpoint, keys } = req.body || {};
    if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string') {
      return res.status(400).json({ message: 'Invalid push subscription.' });
    }
    await PushSubscription.findOneAndUpdate(
      { endpoint },
      { userId: req.user.id, endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
      { upsert: true }
    );
    return res.status(201).json({ message: 'Booking alerts enabled.' });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

module.exports = router;
