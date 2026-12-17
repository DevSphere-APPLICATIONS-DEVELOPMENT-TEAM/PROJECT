const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Ride = require('../models/Ride');
const { setIO } = require('./socketBus');
const {
  SEAT_IDS,
  buildSeatSnapshot,
  ensureSeatLocksSeeded,
  expireRideHolds,
  sweepExpiredSeatHolds,
} = require('../services/seatLockService');

const SEAT_EXPIRY_SWEEP_MS = 30 * 1000;

const initSeatSocket = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  setIO(io);

  io.use((socket, next) => {
    try {
      const authToken = socket.handshake.auth?.token;
      const headerToken = socket.handshake.headers?.authorization?.split(' ')[1];
      const token = authToken || headerToken;

      if (!token) {
        return next(new Error('No token provided'));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.user = decoded;
      return next();
    } catch (_err) {
      return next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('seat:joinRide', async (payload = {}) => {
      try {
        const rideId = typeof payload === 'string' ? payload : payload?.rideId;
        if (!rideId || !mongoose.Types.ObjectId.isValid(rideId)) {
          socket.emit('seat:error', { message: 'Invalid ride ID.' });
          return;
        }

        const room = `ride:${String(rideId)}`;
        await socket.join(room);

        const ride = await Ride.findById(rideId).lean();
        if (!ride) {
          socket.emit('seat:error', { message: 'Ride not found.' });
          return;
        }

        if (!Array.isArray(ride.seatLocks) || ride.seatLocks.length < SEAT_IDS.length) {
          await ensureSeatLocksSeeded(rideId, ride.seatLocks);
        }

        await expireRideHolds(rideId);

        const latestRide = await Ride.findById(rideId).lean();
        if (latestRide) {
          socket.emit('seat:snapshot', buildSeatSnapshot(latestRide));
        }
      } catch (error) {
        socket.emit('seat:error', { message: error.message || 'Unable to join ride room.' });
      }
    });

    socket.on('seat:leaveRide', (payload = {}) => {
      const rideId = typeof payload === 'string' ? payload : payload?.rideId;
      if (rideId) {
        socket.leave(`ride:${String(rideId)}`);
      }
    });
  });

  return io;
};

const startSeatExpirySweep = () => {
  const timer = setInterval(() => {
    sweepExpiredSeatHolds().catch((error) => {
      console.error('Seat expiry sweep error:', error.message);
    });
  }, SEAT_EXPIRY_SWEEP_MS);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return timer;
};

module.exports = {
  initSeatSocket,
  startSeatExpirySweep,
};
