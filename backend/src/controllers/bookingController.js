const Booking = require('../models/Booking');
const Ride = require('../models/Ride');
const User = require('../models/User');
const DriverApplication = require('../models/DriverApplication');
const { SEAT_IDS, releaseLocksForCancellation, resolveEnabledSeatIds, ensureSeatLocksSeeded, buildSeatSnapshot } = require('../services/seatLockService');
const { emitSeatUpdated } = require('../socket/socketBus');
const { notifyUser } = require('../services/pushService');

const bookRide = async (req, res) => {
  try {
    const passengerId = req.user.id;
    const { id: rideId } = req.params;
    const { seatId } = req.body || {};
    const [ride, passenger] = await Promise.all([
      Ride.findById(rideId),
      User.findById(passengerId),
    ]);

    if (!ride || ride.status !== 'approved' || (ride.tripStatus || 'not_started') !== 'not_started' || (ride.departureAt && ride.departureAt <= new Date())) {
      return res.status(404).json({ message: 'Ride not found or unavailable.' });
    }

    if (!passenger || passenger.role !== 'student') {
      return res.status(403).json({ message: 'Only students can book rides.' });
    }

    if (ride.driverId.toString() === passengerId.toString()) {
      return res.status(400).json({ message: 'You cannot book your own ride.' });
    }

    if (ride.femalePassengersOnly && passenger.gender !== 'female') {
      return res.status(403).json({
        message: 'This ride is available to female passengers only.',
      });
    }

    const existingBooking = await Booking.findOne({ rideId, passengerId });
    if (existingBooking && ['requested', 'countered', 'APPROVED', 'CONFIRMED', 'IN_PROGRESS', 'approved_pending_payment', 'booked'].includes(existingBooking.status)) {
      return res.status(409).json({ message: 'You already have an active request or booking for this ride.' });
    }
    if (ride.seats < 1) {
      return res.status(409).json({ message: 'This ride has no seats available.' });
    }
    if (!SEAT_IDS.includes(seatId) || !resolveEnabledSeatIds(ride).includes(seatId)) {
      return res.status(400).json({ message: 'Select an available passenger seat first.' });
    }
    if (existingBooking) {
      existingBooking.seatId = seatId;
      existingBooking.status = 'requested';
      existingBooking.originalFare = ride.cost;
      existingBooking.currentFare = ride.cost;
      existingBooking.lastOfferBy = 'passenger';
      existingBooking.offerHistory = [{ offeredBy: 'passenger', fare: ride.cost }];
      existingBooking.payment_method = null;
      existingBooking.payment_status = 'UNPAID';
      existingBooking.payment_proof_url = null;
      existingBooking.holdExpiresAt = null;
      existingBooking.confirmedAt = null;
      existingBooking.attendance = 'pending';
      existingBooking.boardedAt = null;
      existingBooking.cancelledAt = null;
      await existingBooking.save();
      return res.status(200).json({ message: 'Ride request sent to the driver.', booking: existingBooking });
    }
    const booking = await Booking.create({ rideId, passengerId, seatId, status: 'requested', originalFare: ride.cost, currentFare: ride.cost, lastOfferBy: 'passenger', offerHistory: [{ offeredBy: 'passenger', fare: ride.cost }] });
    return res.status(201).json({ message: 'Ride request sent to the driver.', booking });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'You already requested this ride.' });
    return res.status(500).json({ message: error.message });
  }
};

const getMyBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({
      passengerId: req.user.id,
      status: { $in: ['requested', 'countered', 'APPROVED', 'CONFIRMED', 'approved_pending_payment', 'booked', 'rejected', 'REJECTED', 'cancelled', 'cancelled_by_driver', 'expired', 'payment_failed', 'no_show', 'in_progress', 'completed'] },
    })
      .populate({
        path: 'rideId',
        populate: { path: 'driverId', select: 'name profilePicture matricNumber gender isDriver' },
      })
      .sort({ createdAt: -1 });

    const driverIds = bookings.map((booking) => booking.rideId?.driverId?._id).filter(Boolean);
    const driverProfiles = await DriverApplication.find({ userId: { $in: driverIds } }).select('userId duitnow_qr_url').lean();
    const qrByDriverId = new Map(driverProfiles.map((profile) => [String(profile.userId), profile.duitnow_qr_url || '']));
    const bookingsWithQr = bookings.map((booking) => {
      const item = booking.toObject();
      const driverId = item.rideId?.driverId?._id;
      return { ...item, driverQrUrl: driverId ? qrByDriverId.get(String(driverId)) || '' : '' };
    });

    return res.status(200).json({ bookings: bookingsWithQr });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const cancelBooking = async (req, res) => {
  try {
    const ride = await Ride.findById(req.params.id);
    if (!ride || ride.status !== 'approved' || (ride.tripStatus || 'not_started') !== 'not_started') {
      return res.status(400).json({ message: 'This ride can no longer be cancelled.' });
    }

    if (ride.departureAt && ride.departureAt <= new Date()) {
      return res.status(400).json({ message: 'Bookings cannot be cancelled after departure.' });
    }

    const existing = await Booking.findOne({ rideId: req.params.id, passengerId: req.user.id, status: { $in: ['requested', 'countered', 'APPROVED', 'CONFIRMED', 'approved_pending_payment', 'payment_failed', 'booked'] } });
    if (!existing) return res.status(404).json({ message: 'Active ride request not found.' });
    const wasBooked = ['APPROVED', 'CONFIRMED', 'approved_pending_payment', 'booked'].includes(existing.status);
    const booking = await Booking.findOneAndUpdate(
      {
        rideId: req.params.id,
        passengerId: req.user.id,
        status: { $in: ['requested', 'countered', 'APPROVED', 'CONFIRMED', 'approved_pending_payment', 'payment_failed', 'booked'] },
      },
      { $set: { status: 'cancelled', cancelledAt: new Date() } },
      { new: true }
    );

    if (!booking) {
      return res.status(404).json({ message: 'Active booking not found.' });
    }

    if (wasBooked) await Ride.updateOne({ _id: req.params.id, status: { $in: ['approved', 'completed'] } }, { $inc: { seats: 1 } });

    await releaseLocksForCancellation({
      rideId: req.params.id,
      userId: req.user.id,
      bookingId: booking._id,
    });

    return res.status(200).json({ message: 'Booking cancelled.', booking });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getMyBookingForRide = async (req, res) => {
  try {
    const booking = await Booking.findOne({
      rideId: req.params.id,
      passengerId: req.user.id,
      status: { $in: ['requested', 'countered', 'APPROVED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'approved_pending_payment', 'booked'] },
    }).select('_id status currentFare originalFare lastOfferBy seatId payment_method payment_status payment_proof_url');

    return res.status(200).json({ booking });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getIncomingBookings = async (req, res) => {
  try {
    const rides = await Ride.find({ driverId: req.user.id }).select('_id');
    const bookings = await Booking.find({ rideId: { $in: rides.map((ride) => ride._id) }, status: { $in: ['requested', 'countered', 'APPROVED', 'CONFIRMED', 'approved_pending_payment', 'payment_failed', 'booked', 'in_progress', 'completed', 'no_show'] } })
      .populate('passengerId', 'name profilePicture').populate('rideId', 'pickup destination departureDate departureTime cost').sort({ createdAt: 1 });
    return res.status(200).json({ bookings });
  } catch (error) { return res.status(500).json({ message: error.message }); }
};

const respondToBooking = async (req, res) => {
  try {
    const { action, fare } = req.body;
    const booking = await Booking.findById(req.params.bookingId).populate('rideId');
    if (!booking) return res.status(404).json({ message: 'Ride request not found.' });
    const isDriver = booking.rideId.driverId.toString() === req.user.id;
    const isPassenger = booking.passengerId.toString() === req.user.id;
    if (!isDriver && !isPassenger) return res.status(403).json({ message: 'You cannot respond to this request.' });
    if (!['requested', 'countered'].includes(booking.status)) return res.status(409).json({ message: 'This request is no longer open for negotiation.' });
    if ((isDriver && booking.lastOfferBy === 'driver') || (isPassenger && booking.lastOfferBy === 'passenger')) return res.status(409).json({ message: 'Wait for the other person to respond first.' });

    if (action === 'decline') {
      booking.status = isDriver ? 'rejected' : 'cancelled';
    } else if (action === 'counter') {
      const amount = Number(fare);
      const floor = booking.originalFare * 0.9;
      const ceiling = booking.originalFare * 1.1;
      if (!Number.isFinite(amount) || amount < floor || amount > ceiling) return res.status(400).json({ message: `Counteroffer must be within 10% of the listed fare (RM ${floor.toFixed(2)}–RM ${ceiling.toFixed(2)}).` });
      booking.currentFare = Math.round(amount * 100) / 100;
      booking.lastOfferBy = isDriver ? 'driver' : 'passenger';
      booking.status = 'countered';
      booking.offerHistory.push({ offeredBy: booking.lastOfferBy, fare: booking.currentFare });
    } else if (action === 'accept') {
      if (isDriver && booking.status === 'countered' && booking.lastOfferBy === 'driver') return res.status(409).json({ message: 'Wait for the passenger to respond to your latest offer.' });
      if (isPassenger && booking.lastOfferBy !== 'driver') return res.status(409).json({ message: 'There is no driver offer to accept.' });
      if (isPassenger) {
        booking.status = 'requested';
        booking.lastOfferBy = 'passenger';
        await booking.save();
        return res.status(200).json({ booking, message: 'Fare accepted. The driver can now approve your request.' });
      }
      let reserved;
      if (booking.seatId) {
        const ride = await Ride.findById(booking.rideId._id).lean();
        if (!ride || !resolveEnabledSeatIds(ride).includes(booking.seatId)) return res.status(409).json({ message: 'The requested seat is no longer available.' });
        if (!Array.isArray(ride.seatLocks) || ride.seatLocks.length < SEAT_IDS.length) await ensureSeatLocksSeeded(ride._id, ride.seatLocks);
        reserved = await Ride.findOneAndUpdate(
          {
            _id: booking.rideId._id,
            status: 'approved',
            seats: { $gt: 0 },
            seatLocks: { $elemMatch: { seatId: booking.seatId, status: 'available' } },
          },
          {
            $inc: { seats: -1 },
            $set: {
              'seatLocks.$[seat].status': 'booked',
              'seatLocks.$[seat].userId': booking.passengerId,
              'seatLocks.$[seat].bookingId': booking._id,
              'seatLocks.$[seat].holdExpiresAt': null,
            },
          },
          { new: true, arrayFilters: [{ 'seat.seatId': booking.seatId }] }
        );
      } else {
        reserved = await Ride.findOneAndUpdate({ _id: booking.rideId._id, status: 'approved', seats: { $gt: 0 } }, { $inc: { seats: -1 } }, { new: true });
      }
      if (!reserved) return res.status(409).json({ message: 'No seats remain on this ride.' });
      if (booking.seatId) emitSeatUpdated(booking.rideId._id, buildSeatSnapshot(reserved));
      booking.status = 'approved_pending_payment';
    } else return res.status(400).json({ message: 'Choose accept, decline, or counter.' });

    await booking.save();
    if (isDriver) {
      const route = `${booking.rideId.pickup} to ${booking.rideId.destination}`;
      const [title, body] = booking.status === 'approved_pending_payment'
        ? ['Booking accepted', `Your driver accepted your booking: ${route}.`]
        : booking.status === 'rejected'
          ? ['Booking declined', `Your driver declined your request: ${route}.`]
          : ['New fare offer', `Your driver offered RM ${booking.currentFare.toFixed(2)}: ${route}.`];
      // Not awaited, so a slow push service does not delay the driver.
      notifyUser(booking.passengerId, { title, body, url: '/activity' });
    }
    return res.status(200).json({ booking });
  } catch (error) { return res.status(500).json({ message: error.message }); }
};

const selectPaymentMethod = async (req, res) => {
  try {
    const { payment_method: method } = req.body || {};
    if (!['CASH', 'ONLINE'].includes(method)) {
      return res.status(400).json({ message: 'Choose cash or online payment.' });
    }

    const booking = await Booking.findOne({ _id: req.params.id, passengerId: req.user.id });
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (!['APPROVED', 'approved_pending_payment', 'payment_failed'].includes(booking.status)) {
      return res.status(409).json({ message: 'The driver must approve this request before payment.' });
    }
    if (booking.holdExpiresAt && booking.holdExpiresAt <= new Date()) {
      booking.status = 'expired';
      await booking.save();
      await releaseLocksForCancellation({ rideId: booking.rideId, bookingId: booking._id });
      await Ride.updateOne({ _id: booking.rideId }, { $inc: { seats: 1 } });
      return res.status(409).json({ message: 'Your seat hold expired. Please request the seat again.' });
    }

    if (method === 'CASH') {
      booking.payment_method = 'CASH';
      booking.payment_status = 'UNPAID';
      booking.payment_proof_url = null;
      booking.status = 'CONFIRMED';
      booking.confirmedAt = new Date();
      await booking.save();
      return res.status(200).json({ booking, message: 'Cash selected. Your booking is confirmed.' });
    }

    const ride = await Ride.findById(booking.rideId).select('driverId');
    const driverProfile = ride ? await DriverApplication.findOne({ userId: ride.driverId }).select('duitnow_qr_url') : null;
    if (!driverProfile?.duitnow_qr_url) {
      return res.status(409).json({ message: 'The driver has not added a DuitNow QR code. Choose cash or contact the driver.' });
    }
    booking.payment_method = 'ONLINE';
    booking.payment_status = 'UNPAID';
    booking.payment_proof_url = null;
    booking.status = 'approved_pending_payment';
    await booking.save();
    return res.status(200).json({ booking, driver_qr_url: driverProfile.duitnow_qr_url, agreed_fare: booking.currentFare });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to select payment method.' });
  }
};

const submitPayment = async (req, res) => {
  try {
    const proofUrl = String(req.body?.payment_proof_url || '').trim();
    const validImage = /^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=]+$/i.test(proofUrl) || /^https:\/\//i.test(proofUrl);
    if (!validImage || proofUrl.length > 7_000_000) return res.status(400).json({ message: 'Upload a valid payment receipt image under 5 MB.' });
    const booking = await Booking.findOne({ _id: req.params.id, passengerId: req.user.id });
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (!['APPROVED', 'approved_pending_payment'].includes(booking.status) || booking.payment_method !== 'ONLINE') {
      return res.status(409).json({ message: 'Choose Online payment after driver approval before submitting proof.' });
    }
    booking.payment_proof_url = proofUrl;
    booking.payment_status = 'AWAITING_CONFIRMATION';
    await booking.save();
    return res.status(200).json({ message: 'Payment proof sent to the driver.', booking });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to submit payment proof.' });
  }
};

const verifyPayment = async (req, res) => {
  try {
    const { decision } = req.body || {};
    if (!['confirm', 'reject'].includes(decision)) return res.status(400).json({ message: 'Choose Confirm Received or Not Received.' });
    const booking = await Booking.findById(req.params.id).populate('rideId');
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (String(booking.rideId.driverId) !== String(req.user.id)) return res.status(403).json({ message: 'Only this ride’s driver can verify payment.' });
    if (!['APPROVED', 'approved_pending_payment'].includes(booking.status) || booking.payment_method !== 'ONLINE' || booking.payment_status !== 'AWAITING_CONFIRMATION') {
      return res.status(409).json({ message: 'There is no submitted online payment to verify.' });
    }
    booking.payment_status = decision === 'confirm' ? 'PAID' : 'REJECTED';
    if (decision === 'confirm') {
      booking.status = 'CONFIRMED';
      booking.confirmedAt = new Date();
    } else {
      booking.status = 'payment_failed';
    }
    await booking.save();
    return res.status(200).json({ booking, message: decision === 'confirm' ? 'Payment confirmed.' : 'Payment marked as not received.' });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to verify payment.' });
  }
};

const updateBookingAttendance = async (req, res) => {
  try {
    const { attendance } = req.body || {};
    if (!['boarded', 'no_show'].includes(attendance)) return res.status(400).json({ message: 'Choose boarded or no-show.' });
    const booking = await Booking.findById(req.params.id).populate('rideId');
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (String(booking.rideId.driverId) !== String(req.user.id)) return res.status(403).json({ message: 'Only this ride’s driver can update passenger attendance.' });
    if (!['CONFIRMED', 'booked'].includes(booking.status) || (booking.rideId.tripStatus || 'not_started') !== 'not_started') {
      return res.status(409).json({ message: 'Attendance can only be recorded for confirmed passengers before the trip starts.' });
    }
    if ((booking.attendance || 'pending') !== 'pending') return res.status(409).json({ message: 'Attendance has already been recorded.' });
    booking.attendance = attendance;
    if (attendance === 'no_show') {
      booking.status = 'NO_SHOW';
      if (booking.seatId) {
        const ride = await Ride.findOneAndUpdate(
          { _id: booking.rideId._id, seatLocks: { $elemMatch: { bookingId: booking._id, status: 'booked' } } },
          { $inc: { seats: 1 }, $set: { 'seatLocks.$.status': 'available', 'seatLocks.$.userId': null, 'seatLocks.$.bookingId': null, 'seatLocks.$.holdExpiresAt': null } },
          { new: true }
        );
        if (ride) emitSeatUpdated(ride._id, buildSeatSnapshot(ride));
      }
    } else {
      booking.boardedAt = new Date();
    }
    await booking.save();
    return res.status(200).json({ booking });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to update attendance.' });
  }
};

const markPassengerStatus = async (req, res) => {
  req.body = { ...(req.body || {}), attendance: req.body?.action || req.body?.attendance };
  return updateBookingAttendance(req, res);
};

const confirmCashCollection = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id).populate('rideId');
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (String(booking.rideId.driverId) !== String(req.user.id)) return res.status(403).json({ message: 'Only this ride’s driver can confirm cash collection.' });
    if (!['completed', 'COMPLETED'].includes(booking.status) || booking.payment_method !== 'CASH' || booking.payment_status !== 'UNPAID') {
      return res.status(409).json({ message: 'Cash can be confirmed after the trip is complete.' });
    }
    booking.payment_status = 'PAID';
    await booking.save();
    return res.status(200).json({ booking, message: 'Cash collection confirmed.' });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to confirm cash collection.' });
  }
};

const submitBookingReview = async (req, res) => {
  try {
    const rating = Number(req.body?.rating);
    const comment = String(req.body?.comment || '').trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ message: 'Choose a rating from 1 to 5 stars.' });
    if (comment.length > 1000) return res.status(400).json({ message: 'Review comments must be 1000 characters or fewer.' });
    const booking = await Booking.findOne({ _id: req.params.id, passengerId: req.user.id });
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (!['completed', 'COMPLETED'].includes(booking.status)) return res.status(409).json({ message: 'You can review the driver after the trip is complete.' });
    if (booking.review?.submittedAt) return res.status(409).json({ message: 'A review has already been submitted for this trip.' });
    booking.review = { rating, comment, submittedAt: new Date() };
    await booking.save();
    return res.status(201).json({ booking, message: 'Review submitted.' });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to submit your review.' });
  }
};

const submitPassengerReview = async (req, res) => {
  try {
    const rating = Number(req.body?.rating);
    const comment = String(req.body?.comment || '').trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ message: 'Choose a rating from 1 to 5 stars.' });
    if (comment.length > 1000) return res.status(400).json({ message: 'Review comments must be 1000 characters or fewer.' });
    const booking = await Booking.findById(req.params.id).populate('rideId');
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (String(booking.rideId.driverId) !== String(req.user.id)) return res.status(403).json({ message: 'Only this ride’s driver can review the passenger.' });
    if (!['completed', 'COMPLETED'].includes(booking.status)) return res.status(409).json({ message: 'You can review the passenger after the trip is complete.' });
    if (booking.passengerReview?.submittedAt) return res.status(409).json({ message: 'A passenger review has already been submitted for this trip.' });
    booking.passengerReview = { rating, comment, submittedAt: new Date() };
    await booking.save();
    return res.status(201).json({ booking, message: 'Passenger review submitted.' });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to submit passenger review.' });
  }
};

module.exports = { bookRide, getMyBookings, cancelBooking, getMyBookingForRide, getIncomingBookings, respondToBooking, selectPaymentMethod, submitPayment, verifyPayment, updateBookingAttendance, markPassengerStatus, confirmCashCollection, submitBookingReview, submitPassengerReview };
