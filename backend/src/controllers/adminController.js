const User = require('../models/User');
const Ride = require('../models/Ride');
const Booking = require('../models/Booking');

const PASSENGER_STATUSES = ['APPROVED', 'approved_pending_payment', 'CONFIRMED', 'booked', 'IN_PROGRESS', 'in_progress', 'COMPLETED', 'completed', 'NO_SHOW', 'no_show'];
const USER_FIELDS = 'name email matricNumber role isSuspended';

// Read the role from the database, not only from the token
const requireAdmin = async (req, res) => {
  if (await User.exists({ _id: req.user.id, role: 'admin' })) return true;
  res.status(403).json({ message: 'Access denied. Admin only.' });
  return false;
};

// A passenger's report is about the driver; a driver's report is about the passengers
const getReportedUsers = async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;

    const rides = await Ride.find({ 'safetyReports.0': { $exists: true } })
      .select('driverId pickup destination departureDate safetyReports')
      .populate('driverId', USER_FIELDS)
      .populate('safetyReports.reporterId', 'name');

    const reported = new Map();
    for (const ride of rides) {
      const passengers = (await Booking.find({ rideId: ride._id, status: { $in: PASSENGER_STATUSES } })
        .populate('passengerId', USER_FIELDS))
        .map((booking) => booking.passengerId);

      for (const report of ride.safetyReports) {
        const reporterId = String(report.reporterId?._id);
        const fromDriver = reporterId === String(ride.driverId?._id);
        for (const user of fromDriver ? passengers : [ride.driverId]) {
          if (!user || user.role === 'admin') continue;
          const key = String(user._id);
          if (!reported.has(key)) reported.set(key, { user, reports: [] });
          reported.get(key).reports.push({
            _id: report._id,
            message: report.message,
            createdAt: report.createdAt,
            reporterName: report.reporterId?.name || 'CampusRide user',
            trip: `${ride.pickup} to ${ride.destination}, ${ride.departureDate}`,
          });
        }
      }
    }

    return res.status(200).json({ reportedUsers: [...reported.values()] });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to load reported users.' });
  }
};

const setSuspension = async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;

    const suspended = req.body?.suspended;
    if (typeof suspended !== 'boolean') return res.status(400).json({ message: 'Choose suspend or restore.' });

    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.role === 'admin') return res.status(400).json({ message: 'Admin accounts cannot be suspended.' });

    await User.updateOne({ _id: user._id }, { $set: { isSuspended: suspended, suspendedAt: suspended ? new Date() : null } });
    return res.status(200).json({ message: suspended ? `${user.name} has been suspended.` : `${user.name} can log in again.` });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to update this account.' });
  }
};

// Days are counted in Malaysia time (UTC+8), wherever the server runs
const MYT_OFFSET = 8 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

const getStats = async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;

    const local = new Date(Date.now() + MYT_OFFSET);
    const start = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - MYT_OFFSET);
    const end = new Date(start.getTime() + DAY);
    const weekAgo = new Date(end.getTime() - 7 * DAY);

    const [totalBookings, bookingsToday, totalRides, ridesToday, totalUsers, drivers, passengers] = await Promise.all([
      Booking.countDocuments(),
      Booking.countDocuments({ createdAt: { $gte: start, $lt: end } }),
      Ride.countDocuments(),
      Ride.countDocuments({ departureAt: { $gte: start, $lt: end }, status: { $nin: ['cancelled', 'rejected'] } }),
      User.countDocuments({ role: 'student' }),
      Ride.distinct('driverId', { createdAt: { $gte: weekAgo } }),
      Booking.distinct('passengerId', { updatedAt: { $gte: weekAgo } }),
    ]);
    const activeUsers = new Set([...drivers, ...passengers].map(String)).size;

    return res.status(200).json({ totalBookings, bookingsToday, totalRides, ridesToday, totalUsers, activeUsers });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to load statistics.' });
  }
};

module.exports = { getReportedUsers, setSuspension, getStats };
