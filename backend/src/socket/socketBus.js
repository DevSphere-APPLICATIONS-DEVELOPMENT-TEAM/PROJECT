let ioInstance = null;

const setIO = (io) => {
  ioInstance = io;
};

const getIO = () => ioInstance;

const emitSeatUpdated = (rideId, snapshot) => {
  if (!ioInstance || !rideId || !snapshot) return;
  ioInstance.to(`ride:${String(rideId)}`).emit('seat:updated', snapshot);
};

module.exports = {
  setIO,
  getIO,
  emitSeatUpdated,
};
