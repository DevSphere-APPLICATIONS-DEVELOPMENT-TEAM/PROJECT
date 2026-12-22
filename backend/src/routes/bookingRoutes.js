const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { selectPaymentMethod, submitPayment, verifyPayment } = require('../controllers/bookingController');

const router = express.Router();

router.post('/:id/payment-method', authMiddleware, selectPaymentMethod);
router.post('/:id/submit-payment', authMiddleware, submitPayment);
router.post('/:id/verify-payment', authMiddleware, verifyPayment);

module.exports = router;
