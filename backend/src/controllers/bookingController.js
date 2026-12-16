const Booking = require('../models/Booking');
const Ride = require('../models/Ride');
const User = require('../models/User');

const bookRide = async (req, res) => {
  let reservedRide = false;

  try {
    const passengerId = req.user.id;
    const { id: rideId } = req.params;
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
    if (existingBooking?.status === 'booked') {
      return res.status(409).json({ message: 'You have already booked this ride.' });
    }

    const availableRide = await Ride.findOneAndUpdate(
      { _id: rideId, status: 'approved', seats: { $gt: 0 } },
      { $inc: { seats: -1 } },
      { new: true }
    );

    if (!availableRide) {
      return res.status(409).json({ message: 'This ride has no seats available.' });
    }
    reservedRide = true;

    let booking;
    if (existingBooking) {
      booking = await Booking.findOneAndUpdate(
        { _id: existingBooking._id, status: 'cancelled' },
        { $set: { status: 'booked', cancelledAt: null } },
        { new: true }
      );

      if (!booking) {
        await Ride.updateOne({ _id: rideId }, { $inc: { seats: 1 } });
        reservedRide = false;
        return res.status(409).json({ message: 'You have already booked this ride.' });
      }
    } else {
      try {
        booking = await Booking.create({ rideId, passengerId, status: 'booked' });
      } catch (error) {
        if (error.code !== 11000) throw error;
        await Ride.updateOne({ _id: rideId }, { $inc: { seats: 1 } });
        reservedRide = false;
        return res.status(409).json({ message: 'You have already booked this ride.' });
      }
    }

    return res.status(201).json({ message: 'Ride booked successfully.', booking });
  } catch (error) {
    if (reservedRide) {
      await Ride.updateOne({ _id: req.params.id }, { $inc: { seats: 1 } });
    }
    return res.status(500).json({ message: error.message });
  }
};

const getMyBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({
      passengerId: req.user.id,
      status: { $in: ['booked', 'cancelled_by_driver'] },
    })
      .populate({
        path: 'rideId',
        populate: { path: 'driverId', select: 'name profilePicture' },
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

    const booking = await Booking.findOneAndUpdate(
      {
        rideId: req.params.id,
        passengerId: req.user.id,
        status: 'booked',
      },
      { $set: { status: 'cancelled', cancelledAt: new Date() } },
      { new: true }
    );

    if (!booking) {
      return res.status(404).json({ message: 'Active booking not found.' });
    }

    await Ride.updateOne(
      { _id: req.params.id, status: 'approved' },
      { $inc: { seats: 1 } }
    );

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
      status: 'booked',
    }).select('_id status');

    return res.status(200).json({ booking });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

module.exports = { bookRide, getMyBookings, cancelBooking, getMyBookingForRide };
