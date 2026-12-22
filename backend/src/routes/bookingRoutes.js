const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { selectPaymentMethod, submitPayment, verifyPayment, markPassengerStatus } = require('../controllers/bookingController');

const router = express.Router();

router.post('/:id/payment-method', authMiddleware, selectPaymentMethod);
router.post('/:id/submit-payment', authMiddleware, submitPayment);
router.post('/:id/verify-payment', authMiddleware, verifyPayment);
router.post('/:id/boarding', authMiddleware, markPassengerStatus);

module.exports = router;
