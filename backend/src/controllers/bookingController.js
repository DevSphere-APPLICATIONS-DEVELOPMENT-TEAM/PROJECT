const Booking = require('../models/Booking');
const Ride = require('../models/Ride');
const User = require('../models/User');
const { releaseLocksForCancellation, resolveEnabledSeatIds, ensureSeatLocksSeeded, buildSeatSnapshot } = require('../services/seatLockService');
const { emitSeatUpdated } = require('../socket/socketBus');
const SEAT_IDS = ['front_left', 'rear_left', 'rear_middle', 'rear_right'];

const bookRide = async (req, res) => {
  try {
    const passengerId = req.user.id;
    const { id: rideId } = req.params;
    const { seatId } = req.body || {};
    const [ride, passenger] = await Promise.all([
      Ride.findById(rideId),
      User.findById(passengerId),
    ]);

    if (!ride || ride.status !== 'approved') {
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
    if (existingBooking && ['requested', 'countered', 'booked'].includes(existingBooking.status)) {
      return res.status(409).json({ message: 'You already have an active request or booking for this ride.' });
    }
    if (ride.seats < 1) {
      return res.status(409).json({ message: 'This ride has no seats available.' });
    }
    if (!SEAT_IDS.includes(seatId) || !resolveEnabledSeatIds(ride).includes(seatId)) {
      return res.status(400).json({ message: 'Select an available passenger seat first.' });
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
      status: { $in: ['requested', 'countered', 'booked', 'rejected', 'cancelled', 'cancelled_by_driver'] },
    })
      .populate({
        path: 'rideId',
        populate: { path: 'driverId', select: 'name profilePicture matricNumber gender isDriver' },
      })
      .sort({ createdAt: -1 });

    return res.status(200).json({ bookings });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const cancelBooking = async (req, res) => {
  try {
    const ride = await Ride.findById(req.params.id);
    if (!ride || ride.status !== 'approved') {
      return res.status(400).json({ message: 'This ride can no longer be cancelled.' });
    }

    if (ride.departureAt && ride.departureAt <= new Date()) {
      return res.status(400).json({ message: 'Bookings cannot be cancelled after departure.' });
    }

    const existing = await Booking.findOne({ rideId: req.params.id, passengerId: req.user.id, status: { $in: ['requested', 'countered', 'booked'] } });
    if (!existing) return res.status(404).json({ message: 'Active ride request not found.' });
    const wasBooked = existing.status === 'booked';
    const booking = await Booking.findOneAndUpdate(
      {
        rideId: req.params.id,
        passengerId: req.user.id,
        status: { $in: ['requested', 'countered', 'booked'] },
      },
      { $set: { status: 'cancelled', cancelledAt: new Date() } },
      { new: true }
    );

    if (!booking) {
      return res.status(404).json({ message: 'Active booking not found.' });
    }

    if (wasBooked) await Ride.updateOne({ _id: req.params.id, status: 'approved' }, { $inc: { seats: 1 } });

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
      status: { $in: ['requested', 'countered', 'booked'] },
    }).select('_id status currentFare originalFare lastOfferBy seatId');

    return res.status(200).json({ booking });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getIncomingBookings = async (req, res) => {
  try {
    const rides = await Ride.find({ driverId: req.user.id }).select('_id');
    const bookings = await Booking.find({ rideId: { $in: rides.map((ride) => ride._id) }, status: { $in: ['requested', 'countered', 'booked'] } })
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
      let reserved;
      if (booking.seatId) {
        const ride = await Ride.findById(booking.rideId._id).lean();
        if (!ride || !resolveEnabledSeatIds(ride).includes(booking.seatId)) return res.status(409).json({ message: 'The requested seat is no longer available.' });
        if (!Array.isArray(ride.seatLocks) || ride.seatLocks.length < 4) await ensureSeatLocksSeeded(ride._id, ride.seatLocks);
        reserved = await Ride.findOneAndUpdate({ _id: booking.rideId._id, status: 'approved', seats: { $gt: 0 }, seatLocks: { $elemMatch: { seatId: booking.seatId, status: 'available' } } }, { $inc: { seats: -1 }, $set: { 'seatLocks.$[seat].status': 'booked', 'seatLocks.$[seat].userId': booking.passengerId, 'seatLocks.$[seat].bookingId': booking._id, 'seatLocks.$[seat].holdExpiresAt': null } }, { new: true, arrayFilters: [{ 'seat.seatId': booking.seatId }] });
      } else {
        reserved = await Ride.findOneAndUpdate({ _id: booking.rideId._id, status: 'approved', seats: { $gt: 0 } }, { $inc: { seats: -1 } }, { new: true });
      }
      if (!reserved) return res.status(409).json({ message: 'No seats remain on this ride.' });
      if (booking.seatId) emitSeatUpdated(booking.rideId._id, buildSeatSnapshot(reserved));
      booking.status = 'booked';
    } else return res.status(400).json({ message: 'Choose accept, decline, or counter.' });

    await booking.save();
    return res.status(200).json({ booking });
  } catch (error) { return res.status(500).json({ message: error.message }); }
};

module.exports = { bookRide, getMyBookings, cancelBooking, getMyBookingForRide, getIncomingBookings, respondToBooking };
