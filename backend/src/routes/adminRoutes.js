const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { getReportedUsers, setSuspension } = require('../controllers/adminController');

const router = express.Router();

router.get('/reported-users', authMiddleware, getReportedUsers);
router.put('/users/:userId/suspension', authMiddleware, setSuspension);

module.exports = router;
