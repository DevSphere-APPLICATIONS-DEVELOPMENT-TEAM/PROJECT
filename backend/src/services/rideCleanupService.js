const Ride = require('../models/Ride');
const Booking = require('../models/Booking');
const Conversation = require('../models/Conversation');

const RIDE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000;

let cleanupTimer = null;
let cleanupRunning = false;

const parseLegacyDeparture = (dateValue, timeValue) => {
  const dateMatch = String(dateValue || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const timeMatch = String(timeValue || '').match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!dateMatch || !timeMatch) return null;

  const [, day, month, year] = dateMatch;
  let hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const period = timeMatch[3].toUpperCase();
  if (period === 'PM' && hour !== 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;

  const date = new Date(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+08:00`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const findExpiredRideIds = async (cutoff) => {
  const expired = await Ride.find({ departureAt: { $lte: cutoff } }).distinct('_id');
  const legacyRides = await Ride.find({ departureAt: null }).select('_id departureDate departureTime').lean();

  for (const ride of legacyRides) {
    const departureAt = parseLegacyDeparture(ride.departureDate, ride.departureTime);
    if (departureAt && departureAt <= cutoff) expired.push(ride._id);
  }
  return [...new Set(expired.map(String))];
};

const cleanupExpiredRides = async (now = new Date()) => {
  if (cleanupRunning) return 0;
  cleanupRunning = true;
  try {
    const cutoff = new Date(now.getTime() - RIDE_RETENTION_MS);
    const rideIds = await findExpiredRideIds(cutoff);
    if (!rideIds.length) return 0;

    await Booking.deleteMany({ rideId: { $in: rideIds } });
    await Conversation.deleteMany({ rideId: { $in: rideIds } });
    const result = await Ride.deleteMany({ _id: { $in: rideIds } });
    if (result.deletedCount) console.log(`Removed ${result.deletedCount} rides older than 7 days and their related records.`);
    return result.deletedCount || 0;
  } finally {
    cleanupRunning = false;
  }
};

const startRideCleanupSweep = () => {
  if (cleanupTimer) return cleanupTimer;
  cleanupExpiredRides().catch((error) => console.error('Initial ride cleanup failed:', error.message));
  cleanupTimer = setInterval(() => {
    cleanupExpiredRides().catch((error) => console.error('Scheduled ride cleanup failed:', error.message));
  }, CLEANUP_INTERVAL_MS);
  cleanupTimer.unref?.();
  return cleanupTimer;
};

module.exports = { cleanupExpiredRides, startRideCleanupSweep };
