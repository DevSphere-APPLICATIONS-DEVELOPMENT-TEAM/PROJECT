const mongoose = require('mongoose');
const Ride = require('../models/Ride');
const User = require('../models/User');
const { emitSeatUpdated } = require('../socket/socketBus');
const {
  SEAT_IDS,
  SEAT_HOLD_DURATION_MS,
  isValidSeatId,
  resolveEnabledSeatIds,
  buildSeatSnapshot,
  ensureSeatLocksSeeded,
  expireRideHolds,
} = require('../services/seatLockService');

const getRideSeats = async (req, res) => {
  try {
    const { id: rideId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(rideId)) {
      return res.status(400).json({ message: 'Invalid ride ID.' });
    }

    const ride = await Ride.findById(rideId).lean();
    if (!ride) {
      return res.status(404).json({ message: 'Ride not found.' });
    }

    if (!Array.isArray(ride.seatLocks) || ride.seatLocks.length < SEAT_IDS.length) {
      await ensureSeatLocksSeeded(rideId, ride.seatLocks);
    }

    await expireRideHolds(rideId);

    const latestRide = await Ride.findById(rideId).lean();
    return res.status(200).json(buildSeatSnapshot(latestRide));
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const holdSeat = async (req, res) => {
  try {
    const { id: rideId } = req.params;
    const { seatId } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(rideId)) {
      return res.status(400).json({ message: 'Invalid ride ID.' });
    }

    if (!isValidSeatId(seatId)) {
      return res.status(400).json({ message: 'Invalid seat ID.' });
    }

    if (!req.user?.id || !mongoose.Types.ObjectId.isValid(req.user.id)) {
      return res.status(401).json({ message: 'Unauthorized.' });
    }

    const ride = await Ride.findById(rideId).lean();
    if (!ride || ride.status !== 'approved') {
      return res.status(404).json({ message: 'Ride not found or no longer available.' });
    }

    if (String(ride.driverId) === String(req.user.id)) {
      return res.status(403).json({ message: 'Drivers cannot hold seats on their own ride.' });
    }

    if (ride.femalePassengersOnly) {
      const passenger = await User.findById(req.user.id).select('gender').lean();
      if (!passenger || passenger.gender !== 'female') {
        return res.status(403).json({
          message: 'This ride is available to female passengers only.',
        });
      }
    }

    const enabledSeatIds = resolveEnabledSeatIds(ride);
    if (!enabledSeatIds.includes(seatId)) {
      return res.status(400).json({ message: 'Selected seat is not available on this ride.' });
    }

    if (!Array.isArray(ride.seatLocks) || ride.seatLocks.length < SEAT_IDS.length) {
      await ensureSeatLocksSeeded(rideId, ride.seatLocks);
    }

    const now = new Date();
    const holdExpiresAt = new Date(now.getTime() + SEAT_HOLD_DURATION_MS);
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);

    // Atomically claim the requested seat only if available, expired, or already held by this user
    let updatedRide = await Ride.findOneAndUpdate(
      {
        _id: rideId,
        status: 'approved',
        seatLocks: {
          $elemMatch: {
            seatId,
            $or: [
              { status: 'available' },
              { status: 'held', holdExpiresAt: { $lte: now } },
              { status: 'held', userId: userObjectId },
            ],
          },
        },
      },
      {
        $set: {
          'seatLocks.$[target].status': 'held',
          'seatLocks.$[target].userId': userObjectId,
          'seatLocks.$[target].bookingId': null,
          'seatLocks.$[target].holdExpiresAt': holdExpiresAt,
        },
      },
      {
        new: true,
        arrayFilters: [{ 'target.seatId': seatId }],
      }
    ).lean();

    if (!updatedRide) {
      const latest = await Ride.findById(rideId).lean();
      if (!latest || latest.status !== 'approved') {
        return res.status(404).json({ message: 'Ride not found or no longer available.' });
      }
      return res.status(409).json({
        message: 'Seat is already held or booked by another passenger.',
      });
    }

    // Release any other active hold held by this same user on the ride (single-seat hold)
    // and clean up any expired holds on other seats in one atomic sweep.
    const cleanupResult = await Ride.findOneAndUpdate(
      {
        _id: rideId,
        seatLocks: {
          $elemMatch: {
            seatId: { $ne: seatId },
            status: 'held',
            $or: [{ userId: userObjectId }, { holdExpiresAt: { $lte: now } }],
          },
        },
      },
      {
        $set: {
          'seatLocks.$[other].status': 'available',
          'seatLocks.$[other].userId': null,
          'seatLocks.$[other].bookingId': null,
          'seatLocks.$[other].holdExpiresAt': null,
        },
      },
      {
        new: true,
        arrayFilters: [
          {
            'other.seatId': { $ne: seatId },
            'other.status': 'held',
            $or: [{ 'other.userId': userObjectId }, { 'other.holdExpiresAt': { $lte: now } }],
          },
        ],
      }
    ).lean();

    if (cleanupResult) {
      updatedRide = cleanupResult;
    }

    const snapshot = buildSeatSnapshot(updatedRide, now);
    emitSeatUpdated(rideId, snapshot);

    return res.status(200).json({
      message: 'Seat held for 5 minutes.',
      ...snapshot,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const releaseSeat = async (req, res) => {
  try {
    const { id: rideId } = req.params;
    const { seatId } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(rideId)) {
      return res.status(400).json({ message: 'Invalid ride ID.' });
    }

    if (!isValidSeatId(seatId)) {
      return res.status(400).json({ message: 'Invalid seat ID.' });
    }

    if (!req.user?.id || !mongoose.Types.ObjectId.isValid(req.user.id)) {
      return res.status(401).json({ message: 'Unauthorized.' });
    }

    const ride = await Ride.findById(rideId).lean();
    if (!ride) {
      return res.status(404).json({ message: 'Ride not found.' });
    }

    if (!Array.isArray(ride.seatLocks) || ride.seatLocks.length < SEAT_IDS.length) {
      await ensureSeatLocksSeeded(rideId, ride.seatLocks);
    }

    const now = new Date();
    await expireRideHolds(rideId, now);

    const isDriver = String(ride.driverId) === String(req.user.id);
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);

    const elemMatch = isDriver
      ? { seatId, status: 'held' }
      : { seatId, status: 'held', userId: userObjectId };

    const updatedRide = await Ride.findOneAndUpdate(
      {
        _id: rideId,
        seatLocks: { $elemMatch: elemMatch },
      },
      {
        $set: {
          'seatLocks.$[target].status': 'available',
          'seatLocks.$[target].userId': null,
          'seatLocks.$[target].bookingId': null,
          'seatLocks.$[target].holdExpiresAt': null,
        },
      },
      {
        new: true,
        arrayFilters: [{ 'target.seatId': seatId }],
      }
    ).lean();

    if (updatedRide) {
      const snapshot = buildSeatSnapshot(updatedRide, now);
      emitSeatUpdated(rideId, snapshot);
      return res.status(200).json({
        message: 'Seat hold released.',
        ...snapshot,
      });
    }

    const latestRide = await Ride.findById(rideId).lean();
    const lock = latestRide?.seatLocks?.find((item) => item.seatId === seatId);

    if (lock?.status === 'booked') {
      return res.status(409).json({ message: 'Booked seats cannot be released.' });
    }

    if (lock?.status === 'held' && !isDriver && String(lock.userId) !== String(req.user.id)) {
      return res.status(403).json({ message: 'You can only release a seat that you hold.' });
    }

    return res.status(200).json({
      message: 'Seat is already available.',
      ...buildSeatSnapshot(latestRide, now),
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const confirmSeat = async (req, res) => {
  try {
    const { id: rideId } = req.params;
    const { seatId } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(rideId)) {
      return res.status(400).json({ message: 'Invalid ride ID.' });
    }

    if (!isValidSeatId(seatId)) {
      return res.status(400).json({ message: 'Invalid seat ID.' });
    }

    if (!req.user?.id || !mongoose.Types.ObjectId.isValid(req.user.id)) {
      return res.status(401).json({ message: 'Unauthorized.' });
    }

    const ride = await Ride.findById(rideId).lean();
    if (!ride || ride.status !== 'approved') {
      return res.status(404).json({ message: 'Ride not found or no longer available.' });
    }

    const enabledSeatIds = resolveEnabledSeatIds(ride);
    if (!enabledSeatIds.includes(seatId)) {
      return res.status(400).json({ message: 'Selected seat is not available on this ride.' });
    }

    if (!Array.isArray(ride.seatLocks) || ride.seatLocks.length < SEAT_IDS.length) {
      await ensureSeatLocksSeeded(rideId, ride.seatLocks);
    }

    const now = new Date();
    await expireRideHolds(rideId, now);

    const isDriver = String(ride.driverId) === String(req.user.id);
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);

    // TODO(payment): gate passenger self-confirm behind verified payment status
    const elemMatch = isDriver
      ? { seatId, status: 'held', holdExpiresAt: { $gt: now } }
      : { seatId, status: 'held', userId: userObjectId, holdExpiresAt: { $gt: now } };

    const updatedRide = await Ride.findOneAndUpdate(
      {
        _id: rideId,
        status: 'approved',
        seatLocks: { $elemMatch: elemMatch },
      },
      {
        $set: {
          'seatLocks.$[target].status': 'booked',
          'seatLocks.$[target].holdExpiresAt': null,
        },
      },
      {
        new: true,
        arrayFilters: [{ 'target.seatId': seatId }],
      }
    ).lean();

    if (!updatedRide) {
      const latestRide = await Ride.findById(rideId).lean();
      if (!latestRide || latestRide.status !== 'approved') {
        return res.status(404).json({ message: 'Ride not found or no longer available.' });
      }

      const lock = latestRide.seatLocks?.find((item) => item.seatId === seatId);
      if (lock?.status === 'booked') {
        return res.status(409).json({ message: 'Seat is already booked.' });
      }

      if (lock?.status === 'held' && !isDriver && String(lock.userId) !== String(req.user.id)) {
        return res.status(403).json({ message: 'You can only confirm a seat that you hold.' });
      }

      return res.status(409).json({
        message: 'Seat hold has expired or seat is not currently held. Please hold the seat first.',
      });
    }

    const snapshot = buildSeatSnapshot(updatedRide, now);
    emitSeatUpdated(rideId, snapshot);

    return res.status(200).json({
      message: 'Seat confirmed!',
      ...snapshot,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getRideSeats,
  holdSeat,
  releaseSeat,
  confirmSeat,
};
