const mongoose = require('mongoose');
const Ride = require('../models/Ride');
const Booking = require('../models/Booking');
const { emitSeatUpdated } = require('../socket/socketBus');

const SEAT_IDS = ['front_left', 'rear_left', 'rear_middle', 'rear_right'];

// Must match VisualSeatPicker.tsx DEFAULT_SEAT_ORDER
const DEFAULT_SEAT_ORDER = ['front_left', 'rear_left', 'rear_right', 'rear_middle'];

const SEAT_HOLD_DURATION_MS = 15 * 60 * 1000;

const isValidSeatId = (seatId) => SEAT_IDS.includes(seatId);

const resolveEnabledSeatIds = (ride) => {
  if (Array.isArray(ride?.enabledSeatIds) && ride.enabledSeatIds.length > 0) {
    const valid = ride.enabledSeatIds.filter((id) => isValidSeatId(id));
    if (valid.length > 0) {
      return Array.from(new Set(valid));
    }
  }
  const parsed = Number.isFinite(Number(ride?.seats)) ? Math.floor(Number(ride.seats)) : 0;
  const clamped = Math.max(0, Math.min(4, parsed));
  return DEFAULT_SEAT_ORDER.slice(0, clamped);
};

const buildSeatSnapshot = (ride, now = new Date()) => {
  const enabledSeatIds = resolveEnabledSeatIds(ride);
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
    rideId: String(ride._id),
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
    Array.isArray(existingLocks) ? existingLocks.map((l) => l.seatId) : []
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

module.exports = {
  SEAT_IDS,
  DEFAULT_SEAT_ORDER,
  SEAT_HOLD_DURATION_MS,
  isValidSeatId,
  resolveEnabledSeatIds,
  buildSeatSnapshot,
  ensureSeatLocksSeeded,
  expireRideHolds,
  sweepExpiredSeatHolds,
  releaseLocksForCancellation,
};
