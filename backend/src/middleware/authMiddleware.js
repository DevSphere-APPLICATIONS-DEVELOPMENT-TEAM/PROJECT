const jwt = require('jsonwebtoken');
const User = require('../models/User');

const authMiddleware = async (req, res, next) => {
  let decoded;
  try {
    const token = req.headers.authorization?.split(' ')[1];

    if (!token) {
      return res.status(401).json({ message: 'No token provided' });
    }

    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ message: 'Invalid token' });
  }

  try {
    // A suspended user may still hold a valid token, so check the account too.
    if (await User.exists({ _id: decoded.id, isSuspended: true })) {
      return res.status(403).json({ message: 'Your account has been suspended. Contact the administrator.' });
    }
  } catch (error) {
    return res.status(500).json({ message: 'Unable to verify your account.' });
  }

  req.user = decoded;
  return next();
};

module.exports = authMiddleware;
