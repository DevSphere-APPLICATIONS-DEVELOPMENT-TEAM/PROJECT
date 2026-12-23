const mongoose = require('mongoose');

const {
  SEAT_IDS,
  MIN_PASSENGER_SEATS,
  MAX_PASSENGER_SEATS,
  clampSeatCount,
} = require('../config/seatConfig');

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

    // Remaining passenger seats (decremented on approval; 0 when fully booked)
    seats: {
      type: Number,
      required: true,
      min: 0,
      max: MAX_PASSENGER_SEATS,
    },

    // Fixed passenger capacity offered at publish time (excludes driver).
    // Optional so legacy rides created before this field still load.
    totalSeats: {
      type: Number,
      min: MIN_PASSENGER_SEATS,
      max: MAX_PASSENGER_SEATS,
      validate: {
        validator: (value) => value === undefined || value === null || Number.isInteger(value),
        message: 'Total seats must be a whole number.',
      },
      default: undefined,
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
      latitude: { type: Number, min: -90, max: 90, default: null },
      longitude: { type: Number, min: -180, max: 180, default: null },
      updatedAt: { type: Date, default: null },
    },

    safetyReports: [{
      reporterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      message: { type: String, required: true, maxlength: 1000 },
      createdAt: { type: Date, default: Date.now },
    }],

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

rideSchema.index({ departureAt: 1 });
// Normalize legacy/corrupted seat counts on existing rides (e.g. 22, -1) so
// unrelated saves (cancel ride, trip status) never fail seat validation.
rideSchema.pre('validate', function normalizeLegacySeats() {
  if (!this.isNew) {
    const seats = Number(this.seats);
    if (!Number.isFinite(seats) || seats < 0 || seats > MAX_PASSENGER_SEATS) {
      this.seats = clampSeatCount(this.seats);
    }
    if (this.totalSeats !== undefined && this.totalSeats !== null) {
      const clampedTotal = clampSeatCount(this.totalSeats);
      this.totalSeats = clampedTotal >= MIN_PASSENGER_SEATS ? clampedTotal : undefined;
    }
  }
});

rideSchema.virtual('workflowState').get(function workflowState() {
  if (this.status === 'cancelled') return 'CANCELLED';
  if (this.status === 'completed' || this.tripStatus === 'completed') return 'COMPLETED';
  if (this.tripStatus === 'en_route' || this.tripStatus === 'arrived') return 'IN_PROGRESS';
  if (this.status === 'approved' && Number(this.seats) <= 0) return 'FULL';
  if (this.status === 'approved') return 'OPEN';
  return String(this.status || 'pending').toUpperCase();
});

module.exports = mongoose.model('Ride', rideSchema);
