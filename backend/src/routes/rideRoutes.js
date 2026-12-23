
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
  updateBookingAttendance,
  confirmCashCollection,
  submitBookingReview,
  submitPassengerReview,
} = require('../controllers/bookingController');

const {
  publishRide,
  getApprovedRides,
  getRideDetails,
  getMyRides,
  cancelRide,
  updateTripStatus,
  updateLiveLocation,
  submitSafetyReport,
} = require('../controllers/rideController');

const {
  getRideSeats,
  holdSeat,
  releaseSeat,
  confirmSeat,
} = require('../controllers/seatController');

// Publish a ride
router.post('/', authMiddleware, publishRide);

// Passengers view available rides
router.get('/approved', authMiddleware, getApprovedRides);

// Passenger bookings (keep the named route before /:id)
router.get('/my-bookings', authMiddleware, getMyBookings);
router.get('/incoming-bookings', authMiddleware, getIncomingBookings);
router.post('/bookings/:bookingId/respond', authMiddleware, respondToBooking);
router.patch('/bookings/:id/attendance', authMiddleware, updateBookingAttendance);
router.post('/bookings/:id/confirm-cash', authMiddleware, confirmCashCollection);
router.post('/bookings/:id/review', authMiddleware, submitBookingReview);
router.post('/bookings/:id/passenger-review', authMiddleware, submitPassengerReview);
router.post('/:id/book', authMiddleware, bookRide);
router.get('/:id/my-booking', authMiddleware, getMyBookingForRide);
router.delete('/:id/book', authMiddleware, cancelBooking);

// Real-time seat locking (SCRUM-24)
router.get('/:id/seats', authMiddleware, getRideSeats);
router.post('/:id/seats/hold', authMiddleware, holdSeat);
router.post('/:id/seats/release', authMiddleware, releaseSeat);
router.post('/:id/seats/confirm', authMiddleware, confirmSeat);

// Driver views their own rides
router.get('/my-rides', authMiddleware, getMyRides);

// Passenger views ride details
router.get('/:id', authMiddleware, getRideDetails);

router.put('/:id/cancel', authMiddleware, cancelRide);

// Driver updates trip status
router.put('/:id/trip-status', authMiddleware, updateTripStatus);
router.put('/:id/live-location', authMiddleware, updateLiveLocation);
router.post('/:id/safety-report', authMiddleware, submitSafetyReport);

module.exports = router;
