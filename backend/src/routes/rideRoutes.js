
const express = require('express');
const router = express.Router();

const authMiddleware = require('../middleware/authMiddleware');

const {
  publishRide,
  getApprovedRides,
  getRideDetails,
  getMyRides,
  cancelRide,
  updateTripStatus,
} = require('../controllers/rideController');

// Publish a ride
router.post('/', authMiddleware, publishRide);

// Passengers view available rides
router.get('/approved', authMiddleware, getApprovedRides);

// Driver views their own rides
router.get('/my-rides', authMiddleware, getMyRides);

// Passenger views ride details
router.get('/:id', authMiddleware, getRideDetails);

router.put('/:id/cancel', authMiddleware, cancelRide);

// Driver updates trip status
router.put('/:id/trip-status', authMiddleware, updateTripStatus);

module.exports = router;
