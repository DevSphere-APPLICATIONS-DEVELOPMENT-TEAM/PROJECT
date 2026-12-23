const mongoose = require('mongoose');
const Ride = require('../models/Ride');
const Booking = require('../models/Booking');
const { emitSeatUpdated } = require('../socket/socketBus');

const {
  SEAT_IDS,
  DEFAULT_SEAT_ORDER,
  MIN_PASSENGER_SEATS,
  MAX_PASSENGER_SEATS,
  SEAT_CAPACITY_ERROR,
  parseSeatCapacity,
  clampSeatCount,
} = require('../config/seatConfig');

const SEAT_HOLD_DURATION_MS = 15 * 60 * 1000;

const isValidSeatId = (seatId) => SEAT_IDS.includes(seatId);

/**
 * Passenger capacity (0..11) used to build the seat layout.
 * Prefers the fixed `totalSeats`; legacy rides fall back to clamped `seats`.
 */
const resolveSeatCapacity = (ride) => {
  const total = clampSeatCount(ride?.totalSeats);
  if (total >= MIN_PASSENGER_SEATS) return total;
  return clampSeatCount(ride?.seats);
};

const isActiveLock = (lock, now = new Date()) => {
  if (!lock || !isValidSeatId(lock.seatId)) return false;
  if (lock.status === 'booked') return true;
  if (lock.status !== 'held') return false;
  return !lock.holdExpiresAt || new Date(lock.holdExpiresAt).getTime() > now.getTime();
};

const getActiveLockSeatIds = (ride, now = new Date()) =>
  Array.isArray(ride?.seatLocks)
    ? Array.from(new Set(ride.seatLocks.filter((lock) => isActiveLock(lock, now)).map((lock) => lock.seatId)))
    : [];

const resolveEnabledSeatIds = (ride) => {
  if (Array.isArray(ride?.enabledSeatIds) && ride.enabledSeatIds.length > 0) {
    const valid = ride.enabledSeatIds.filter((id) => isValidSeatId(id));
    if (valid.length > 0) {
      return Array.from(new Set(valid)).slice(0, MAX_PASSENGER_SEATS);
    }
  }
  return DEFAULT_SEAT_ORDER.slice(0, resolveSeatCapacity(ride));
};

const buildSeatSnapshot = (ride, now = new Date()) => {
  // Seats with an active hold/booking always stay visible so locks are never hidden
  const enabledSeatIds = Array.from(
    new Set([...resolveEnabledSeatIds(ride), ...getActiveLockSeatIds(ride, now)])
  );
  const enabledSet = new Set(enabledSeatIds);
  const lockMap = new Map();

  if (Array.isArray(ride?.seatLocks)) {
    for (const lock of ride.seatLocks) {
      if (lock && isValidSeatId(lock.seatId)) {
        lockMap.set(lock.seatId, lock);
      }
    }
  }

  const seats = {};
  const seatStatuses = {};

  for (const seatId of SEAT_IDS) {
    const lock = lockMap.get(seatId);
    const isExpiredHold =
      lock?.status === 'held' &&
      lock.holdExpiresAt &&
      new Date(lock.holdExpiresAt).getTime() <= now.getTime();

    const normalizedStatus =
      !lock || isExpiredHold ? 'available' : lock.status || 'available';

    seats[seatId] = {
      seatId,
      status: normalizedStatus,
      userId:
        normalizedStatus === 'available' || !lock?.userId
          ? null
          : String(lock.userId),
      bookingId:
        normalizedStatus === 'available' || !lock?.bookingId
          ? null
          : String(lock.bookingId),
      holdExpiresAt:
        normalizedStatus === 'held' && lock?.holdExpiresAt
          ? new Date(lock.holdExpiresAt).toISOString()
          : null,
    };

    seatStatuses[seatId] = enabledSet.has(seatId) ? normalizedStatus : 'unavailable';
  }

  return {
    rideId: String(ride?._id ?? ''),
    enabledSeatIds,
    seats,
    seatStatuses,
    holdDurationMs: SEAT_HOLD_DURATION_MS,
    serverTime: now.toISOString(),
  };
};

/**
 * Atomically seeds any missing seat entries on legacy or newly created rides
 * without overwriting concurrent seat updates.
 */
const ensureSeatLocksSeeded = async (rideId, existingLocks = []) => {
  const existingSet = new Set(
    Array.isArray(existingLocks)
      ? existingLocks.filter((l) => l && isValidSeatId(l.seatId)).map((l) => l.seatId)
      : []
  );

  for (const seatId of SEAT_IDS) {
    if (!existingSet.has(seatId)) {
      await Ride.updateOne(
        { _id: rideId, 'seatLocks.seatId': { $ne: seatId } },
        {
          $push: {
            seatLocks: {
              seatId,
              status: 'available',
              userId: null,
              bookingId: null,
              holdExpiresAt: null,
            },
          },
        }
      );
    }
  }
};

/**
 * Atomically resets any expired holds on a single ride and broadcasts `seat:updated`
 * if at least one hold expired.
 */
const expireRideHolds = async (rideId, now = new Date()) => {
  const before = await Ride.findById(rideId, { seatLocks: 1 }).lean();
  const expiredBookingIds = (before?.seatLocks || [])
    .filter((lock) => lock.status === 'held' && lock.holdExpiresAt && new Date(lock.holdExpiresAt) <= now && lock.bookingId)
    .map((lock) => lock.bookingId);
  const expiredSeatCount = (before?.seatLocks || [])
    .filter((lock) => lock.status === 'held' && lock.holdExpiresAt && new Date(lock.holdExpiresAt) <= now).length;
  const result = await Ride.updateOne(
    {
      _id: rideId,
      seatLocks: {
        $elemMatch: {
          status: 'held',
          holdExpiresAt: { $lte: now },
        },
      },
    },
    {
      $set: {
        'seatLocks.$[expired].status': 'available',
        'seatLocks.$[expired].userId': null,
        'seatLocks.$[expired].bookingId': null,
        'seatLocks.$[expired].holdExpiresAt': null,
      },
    },
    {
      arrayFilters: [
        {
          'expired.status': 'held',
          'expired.holdExpiresAt': { $lte: now },
        },
      ],
    }
  );

  if (result.modifiedCount > 0) {
    if (expiredBookingIds.length) {
      await Booking.updateMany(
        { _id: { $in: expiredBookingIds }, status: { $in: ['approved_pending_payment', 'payment_failed'] } },
        { $set: { status: 'expired' } }
      );
    }
    if (expiredSeatCount) await Ride.updateOne({ _id: rideId }, { $inc: { seats: expiredSeatCount } });
    const freshRide = await Ride.findById(rideId).lean();
    if (freshRide) {
      const snapshot = buildSeatSnapshot(freshRide, now);
      emitSeatUpdated(rideId, snapshot);
      return { modified: true, snapshot };
    }
  }

  return { modified: false, snapshot: null };
};

/**
 * Periodic sweep across all rides with expired holds.
 */
const sweepExpiredSeatHolds = async () => {
  const now = new Date();
  const rides = await Ride.find(
    {
      seatLocks: {
        $elemMatch: {
          status: 'held',
          holdExpiresAt: { $lte: now },
        },
      },
    },
    { _id: 1 }
  ).lean();

  for (const ride of rides) {
    await expireRideHolds(ride._id, now);
  }
};

/**
 * Releases any held/booked seat locks for a specific passenger (SCRUM-25 cancellation sync)
 * or for the entire ride (SCRUM-26 driver trip cancellation).
 */
const releaseLocksForCancellation = async ({ rideId, userId = null, bookingId = null }) => {
  if (!rideId || !mongoose.Types.ObjectId.isValid(rideId)) return null;

  const targetFilter = {
    'target.status': { $in: ['held', 'booked'] },
  };

  const elemMatch = {
    status: { $in: ['held', 'booked'] },
  };

  if (userId || bookingId) {
    const userOrBooking = [];
    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
      userOrBooking.push({ userId: new mongoose.Types.ObjectId(userId) });
    }
    if (bookingId && mongoose.Types.ObjectId.isValid(bookingId)) {
      userOrBooking.push({ bookingId: new mongoose.Types.ObjectId(bookingId) });
    }
    if (userOrBooking.length === 0) return null;

    elemMatch.$or = userOrBooking;
    targetFilter.$or = userOrBooking.map((cond) => {
      const mapped = {};
      for (const [k, v] of Object.entries(cond)) {
        mapped[`target.${k}`] = v;
      }
      return mapped;
    });
  }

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
      arrayFilters: [targetFilter],
    }
  ).lean();

  if (updatedRide) {
    const snapshot = buildSeatSnapshot(updatedRide);
    emitSeatUpdated(rideId, snapshot);
    return snapshot;
  }

  return null;
};

/**
 * Validates a driver's request to change a ride's passenger capacity.
 * Rejects invalid values (400) and any capacity that would orphan an active
 * held/booked seat (409). Ready for a future edit-ride endpoint.
 */
const validateSeatCapacityChange = (ride, newSeats, now = new Date()) => {
  const capacity = parseSeatCapacity(newSeats);
  if (capacity === null) {
    return { ok: false, status: 400, message: SEAT_CAPACITY_ERROR };
  }

  const activeSeatIds = getActiveLockSeatIds(ride, now);
  if (capacity < activeSeatIds.length) {
    return {
      ok: false,
      status: 409,
      message: `Seats cannot be reduced below the ${activeSeatIds.length} seat(s) already held or booked on this ride.`,
    };
  }

  const nextEnabled = new Set(DEFAULT_SEAT_ORDER.slice(0, capacity));
  const orphaned = activeSeatIds.filter((seatId) => !nextEnabled.has(seatId));
  if (orphaned.length > 0) {
    return {
      ok: false,
      status: 409,
      message: 'Seats cannot be reduced because a passenger already holds or booked a seat that would be removed.',
    };
  }

  return { ok: true, totalSeats: capacity, seats: capacity - activeSeatIds.length };
};

module.exports = {
  SEAT_IDS,
  DEFAULT_SEAT_ORDER,
  MIN_PASSENGER_SEATS,
  MAX_PASSENGER_SEATS,
  SEAT_CAPACITY_ERROR,
  SEAT_HOLD_DURATION_MS,
  isValidSeatId,
  parseSeatCapacity,
  clampSeatCount,
  resolveSeatCapacity,
  resolveEnabledSeatIds,
  buildSeatSnapshot,
  validateSeatCapacityChange,
  ensureSeatLocksSeeded,
  expireRideHolds,
  sweepExpiredSeatHolds,
  releaseLocksForCancellation,
};
