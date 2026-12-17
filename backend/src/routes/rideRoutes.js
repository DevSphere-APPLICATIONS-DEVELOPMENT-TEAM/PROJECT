
const express = require('express');
const router = express.Router();

const authMiddleware = require('../middleware/authMiddleware');
const {
  bookRide,
  getMyBookings,
  cancelBooking,
  getMyBookingForRide,
  getIncomingBookings,
  respondToBooking,
} = require('../controllers/bookingController');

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

// Passenger bookings (keep the named route before /:id)
router.get('/my-bookings', authMiddleware, getMyBookings);
router.get('/incoming-bookings', authMiddleware, getIncomingBookings);
router.post('/bookings/:bookingId/respond', authMiddleware, respondToBooking);
router.post('/:id/book', authMiddleware, bookRide);
router.get('/:id/my-booking', authMiddleware, getMyBookingForRide);
router.delete('/:id/book', authMiddleware, cancelBooking);

// Driver views their own rides
router.get('/my-rides', authMiddleware, getMyRides);

// Passenger views ride details
router.get('/:id', authMiddleware, getRideDetails);

router.put('/:id/cancel', authMiddleware, cancelRide);

// Driver updates trip status
router.put('/:id/trip-status', authMiddleware, updateTripStatus);

module.exports = router;
