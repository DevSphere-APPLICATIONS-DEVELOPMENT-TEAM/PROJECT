
const Ride = require('../models/Ride');
const User = require('../models/User');
const DriverApplication = require('../models/DriverApplication');
const Booking = require('../models/Booking');
const { releaseLocksForCancellation } = require('../services/seatLockService');
const { parseSeatCapacity, SEAT_CAPACITY_ERROR } = require('../config/seatConfig');

/**
 * Parse departureDate (DD/MM/YYYY) + departureTime (e.g. "8:00 AM")
 * into a JS Date assumed to be in Asia/Kuala_Lumpur (UTC+8).
 */
const parseDepartureStrings = (dateStr, timeStr) => {
  const dateParts = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!dateParts) return null;

  const [, dd, mm, yyyy] = dateParts;

  const timeMatch = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!timeMatch) return null;

  let [, hh, min, period] = timeMatch;
  hh = Number(hh);
  min = Number(min);

  if (period.toUpperCase() === 'PM' && hh !== 12) hh += 12;
  if (period.toUpperCase() === 'AM' && hh === 12) hh = 0;

  // Build ISO string in UTC+8
  const pad = (n) => String(n).padStart(2, '0');
  const iso = `${yyyy}-${pad(mm)}-${pad(dd)}T${pad(hh)}:${pad(min)}:00+08:00`;
  const parsed = new Date(iso);

  return isNaN(parsed.getTime()) ? null : parsed;
};

// Driver publishes a ride
const publishRide = async (req, res) => {
  try {
    const {
      pickup,
      destination,
      departureDate,
      departureTime,
      departureAt,
      seats,
      cost,
      femalePassengersOnly,
    } = req.body;

    if (
      !pickup ||
      !destination ||
      !departureDate ||
      !departureTime ||
      seats === undefined ||
      cost === undefined
    ) {
      return res.status(400).json({
        message: 'Please fill in all ride details.',
      });
    }

    const seatCapacity = parseSeatCapacity(seats);
    if (seatCapacity === null) {
      return res.status(400).json({
        message: SEAT_CAPACITY_ERROR,
      });
    }

    if (
      !Number.isFinite(Number(cost)) ||
      Number(cost) < 0
    ) {
      return res.status(400).json({
        message: 'Invalid seats or cost.',
      });
    }

    // Resolve the canonical departure timestamp
    let resolvedDepartureAt = null;

    if (departureAt) {
      resolvedDepartureAt = new Date(departureAt);
      if (isNaN(resolvedDepartureAt.getTime())) {
        return res.status(400).json({
          message: 'Invalid departure date/time.',
        });
      }
    } else {
      resolvedDepartureAt = parseDepartureStrings(departureDate, departureTime);
      if (!resolvedDepartureAt) {
        return res.status(400).json({
          message: 'Invalid departure date/time format. Use DD/MM/YYYY and h:mm AM/PM.',
        });
      }
    }

    // Departure must be in the future
    if (resolvedDepartureAt <= new Date()) {
      return res.status(400).json({
        message: 'Departure date and time must be in the future.',
      });
    }

    // Only approved drivers can publish rides
    const driverApplication = await DriverApplication.findOne({
      userId: req.user.id,
      status: 'approved',
    });

    const user = await User.findById(req.user.id);

    if (!driverApplication || !user || !user.isDriver) {
      return res.status(403).json({
        message: 'You must be an approved driver to publish a ride.',
      });
    }

    // Save ride as approved immediately
    const ride = await Ride.create({
      driverId: req.user.id,
      pickup,
      destination,
      departureDate,
      departureTime,
      departureAt: resolvedDepartureAt,
      seats: seatCapacity,
      totalSeats: seatCapacity,
      cost: Number(cost),
      femalePassengersOnly: femalePassengersOnly === true,
      status: 'approved',
    });

    res.status(201).json({
      message: 'Ride published successfully!',
      ride,
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Passengers view available rides (with optional route filters)
const getApprovedRides = async (req, res) => {
  try {
    const pickupQuery = (req.query.pickup ?? req.query.origin ?? '')
      .toString()
      .trim();
    const destinationQuery = (req.query.destination ?? '').toString().trim();

    // Completed trips stay visible for 1 hour so passengers see the final status
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

    const filter = {
      $or: [
        { status: 'approved', seats: { $gt: 0 } },
        { status: 'completed', updatedAt: { $gte: oneHourAgo } },
      ],
    };

    if (pickupQuery) {
      filter.pickup = { $regex: escapeRegex(pickupQuery), $options: 'i' };
    }

    if (destinationQuery) {
      filter.destination = {
        $regex: escapeRegex(destinationQuery),
        $options: 'i',
      };
    }

    const rides = await Ride.find(filter).select('-liveLocation -safetyReports')
      .populate('driverId', 'name profilePicture')
      .sort({ createdAt: -1 });

    res.status(200).json({ rides });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

// Passenger views ride and driver details
const getRideDetails = async (req, res) => {
  try {
    const ride = await Ride.findOne({
      _id: req.params.id,
      status: 'approved',
    }).select('-safetyReports').populate(
      'driverId',
      'name matricNumber gender profilePicture'
    );

    if (!ride) {
      return res.status(404).json({
        message: 'Ride not found or no longer available.',
      });
    }

    const driverApplication = await DriverApplication.findOne({
      userId: ride.driverId._id,
    });

    if (!driverApplication) {
      return res.status(404).json({
        message: 'Driver application not found.',
      });
    }

    const rideData = ride.toObject();
    const isDriver = String(ride.driverId._id) === String(req.user.id);
    const hasActiveBooking = isDriver || await Booking.exists({ rideId: ride._id, passengerId: req.user.id, status: { $in: ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'booked'] } });
    if (!hasActiveBooking) rideData.liveLocation = null;

    res.status(200).json({
      ride: rideData,
      driverApplication: {
        vehicleModel: driverApplication.vehicleModel,
        vehicleColor: driverApplication.vehicleColor,
        plateNumber: driverApplication.plateNumber,
        duitnow_qr_url: driverApplication.duitnow_qr_url || '',
      },
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

// Driver views their own rides
const getMyRides = async (req, res) => {
  try {
    const rides = await Ride.find({
      driverId: req.user.id,
    }).sort({ createdAt: -1 });

    res.status(200).json({ rides });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

// Driver cancels their own ride
const cancelRide = async (req, res) => {
  try {
    const ride = await Ride.findOne({
      _id: req.params.id,
      driverId: req.user.id,
    });

    if (!ride) {
      return res.status(404).json({
        message: 'Ride not found.',
      });
    }

    if (
      ride.status === 'cancelled' ||
      ride.status === 'completed' ||
      ride.status === 'rejected' ||
      (ride.tripStatus || 'not_started') !== 'not_started'
    ) {
      return res.status(400).json({
        message: 'This ride cannot be cancelled.',
      });
    }

    ride.status = 'cancelled';
    await ride.save();

    // Keep a cancellation record on each booking so passengers see the update
    // in Activity the next time they open the app.
    await Booking.updateMany(
      { rideId: ride._id, status: { $in: ['APPROVED', 'CONFIRMED', 'approved_pending_payment', 'booked'] } },
      { $set: { status: 'cancelled_by_driver', cancelledAt: new Date() } }
    );

    await releaseLocksForCancellation({ rideId: ride._id });

    res.status(200).json({
      message: 'Ride cancelled successfully!',
      ride,
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

// Allowed order: not_started -> en_route -> arrived -> completed
const NEXT_TRIP_STATUS = {
  not_started: 'en_route',
  en_route: 'arrived',
  arrived: 'completed',
};

// Driver updates the trip status of their own ride
const updateTripStatus = async (req, res) => {
  try {
    const { tripStatus } = req.body;

    const ride = await Ride.findOne({
      _id: req.params.id,
      driverId: req.user.id,
    });

    if (!ride) {
      return res.status(404).json({
        message: 'Ride not found.',
      });
    }

    if (ride.status !== 'approved') {
      return res.status(400).json({
        message: 'This ride can no longer be updated.',
      });
    }

    const current = ride.tripStatus || 'not_started';

    if (tripStatus === 'en_route') {
      const unpaidPassenger = await Booking.exists({ rideId: ride._id, status: { $in: ['approved_pending_payment', 'payment_failed'] } });
      if (unpaidPassenger) return res.status(409).json({ message: 'Resolve all approved passenger payment steps before starting the trip.' });
      const unrecordedPassenger = await Booking.exists({ rideId: ride._id, status: 'CONFIRMED', boardedAt: null });
      if (unrecordedPassenger) return res.status(409).json({ message: 'Mark every confirmed passenger as boarded or no-show before starting the trip.' });
    }

    if (NEXT_TRIP_STATUS[current] !== tripStatus) {
      return res.status(400).json({
        message: 'Invalid trip status change.',
      });
    }

    if (tripStatus === 'en_route') {
      const confirmedBookings = await Booking.find({ rideId: ride._id, status: { $in: ['CONFIRMED', 'booked'] } }).select('attendance').lean();
      if (confirmedBookings.some((booking) => !['boarded', 'no_show'].includes(booking.attendance))) {
        return res.status(409).json({ message: 'Record each confirmed passenger as boarded or no-show before starting the trip.' });
      }
    }

    ride.tripStatus = tripStatus;

    let completedPassengerIds = [];
    if (tripStatus === 'en_route') {
      await Booking.updateMany({ rideId: ride._id, status: { $in: ['CONFIRMED', 'booked'] }, attendance: 'boarded' }, { $set: { status: 'IN_PROGRESS' } });
    }
    if (tripStatus === 'completed') {
      ride.status = 'completed';
      const boardedBookings = await Booking.find({ rideId: ride._id, status: { $in: ['IN_PROGRESS', 'in_progress'] }, $or: [{ attendance: 'boarded' }, { boardedAt: { $ne: null } }] }).select('passengerId').lean();
      completedPassengerIds = [...new Set(boardedBookings.map((booking) => String(booking.passengerId)))];
      await Booking.updateMany({ rideId: ride._id, status: { $in: ['IN_PROGRESS', 'in_progress'] } }, { $set: { status: 'COMPLETED' } });
    }

    await ride.save();

    if (tripStatus === 'completed') {
      await User.updateOne({ _id: ride.driverId }, { $inc: { completed_rides: 1 } });
      if (completedPassengerIds.length) await User.updateMany({ _id: { $in: completedPassengerIds } }, { $inc: { completed_rides: 1 } });
    }

    res.status(200).json({
      message: 'Trip status updated.',
      ride,
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const updateLiveLocation = async (req, res) => {
  try {
    const latitude = Number(req.body?.latitude);
    const longitude = Number(req.body?.longitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return res.status(400).json({ message: 'Provide valid latitude and longitude.' });
    }
    const ride = await Ride.findOne({ _id: req.params.id, driverId: req.user.id, status: 'approved', tripStatus: 'en_route' });
    if (!ride) return res.status(409).json({ message: 'Live location is available only for your active trip.' });
    ride.liveLocation = { latitude, longitude, updatedAt: new Date() };
    await ride.save();
    return res.status(200).json({ liveLocation: ride.liveLocation });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to update live location.' });
  }
};

const submitSafetyReport = async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    if (message.length < 5 || message.length > 1000) return res.status(400).json({ message: 'Describe the safety issue in 5 to 1000 characters.' });
    const ride = await Ride.findById(req.params.id);
    if (!ride) return res.status(404).json({ message: 'Ride not found.' });
    const isDriver = String(ride.driverId) === String(req.user.id);
    const booking = isDriver ? null : await Booking.findOne({ rideId: ride._id, passengerId: req.user.id, status: { $in: ['APPROVED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'NO_SHOW'] } }).select('_id');
    if (!isDriver && !booking) return res.status(403).json({ message: 'Only a ride participant can report a safety issue.' });
    ride.safetyReports.push({ reporterId: req.user.id, message });
    await ride.save();
    return res.status(201).json({ message: 'Safety report saved.', report: ride.safetyReports[ride.safetyReports.length - 1] });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to save safety report.' });
  }
};

const getLiveLocation = async (req, res) => {
  try {
    const ride = await Ride.findById(req.params.id).select('driverId liveLocation tripStatus');
    if (!ride) return res.status(404).json({ message: 'Ride not found.' });
    if (String(ride.driverId) !== String(req.user.id)) {
      const hasBooking = await Booking.exists({ rideId: ride._id, passengerId: req.user.id, status: { $in: ['CONFIRMED', 'IN_PROGRESS', 'in_progress', 'COMPLETED', 'completed'] } });
      if (!hasBooking) return res.status(403).json({ message: 'Only the driver and confirmed passengers can view trip location.' });
    }
    return res.status(200).json({ liveLocation: ride.liveLocation, tripStatus: ride.tripStatus });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Unable to load live location.' });
  }
};

module.exports = {
  updateTripStatus,
  updateLiveLocation,
  submitSafetyReport,
  getLiveLocation,
  publishRide,
  getApprovedRides,
  getRideDetails,
  getMyRides,
  cancelRide,
};
