const mongoose = require('mongoose');

const SEAT_IDS = ['front_left', 'rear_left', 'rear_middle', 'rear_right'];

const seatLockSchema = new mongoose.Schema(
  {
    seatId: {
      type: String,
      enum: SEAT_IDS,
      required: true,
    },
    status: {
      type: String,
      enum: ['available', 'held', 'booked'],
      default: 'available',
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    holdExpiresAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

const rideSchema = new mongoose.Schema(
  {
    driverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    pickup: {
      type: String,
      required: true,
      trim: true,
    },

    destination: {
      type: String,
      required: true,
      trim: true,
    },

    departureDate: {
      type: String,
      required: true,
    },

    departureTime: {
      type: String,
      required: true,
    },

    departureAt: {
      type: Date,
      default: null,
    },

    seats: {
      type: Number,
      required: true,
      min: 1,
    },

    cost: {
      type: Number,
      required: true,
      min: 0,
    },

    femalePassengersOnly: {
      type: Boolean,
      default: false,
    },

    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'completed', 'cancelled'],
      default: 'pending',
    },

    // Driver's progress on the day of the trip (SCRUM-27)
    tripStatus: {
      type: String,
      enum: ['not_started', 'en_route', 'arrived', 'completed'],
      default: 'not_started',
    },
    liveLocation: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      updatedAt: { type: Date, default: null },
    },

    adminRemarks: {
      type: String,
      default: '',
    },

    // Real-time seat lock state for SCRUM-24 (available -> held -> booked)
    seatLocks: {
      type: [seatLockSchema],
      default: [],
    },

    // Optional explicit subset of enabled seat IDs (overrides default order of ride.seats)
    enabledSeatIds: {
      type: [{ type: String, enum: SEAT_IDS }],
      default: undefined,
    },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

rideSchema.virtual('workflowState').get(function workflowState() {
  if (this.status === 'cancelled') return 'CANCELLED';
  if (this.status === 'completed' || this.tripStatus === 'completed') return 'COMPLETED';
  if (this.tripStatus === 'en_route' || this.tripStatus === 'arrived') return 'IN_PROGRESS';
  if (this.status === 'approved' && Number(this.seats) <= 0) return 'FULL';
  if (this.status === 'approved') return 'OPEN';
  return String(this.status || 'pending').toUpperCase();
});

module.exports = mongoose.model('Ride', rideSchema);
