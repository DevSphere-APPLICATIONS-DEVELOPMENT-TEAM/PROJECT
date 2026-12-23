const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema(
  {
    rideId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      required: true,
    },
    passengerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    seatId: {
      type: String,
      enum: ['front_left', 'rear_left', 'rear_middle', 'rear_right'],
      default: null,
    },
    status: {
      type: String,
      enum: ['requested', 'countered', 'APPROVED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'booked', 'approved_pending_payment', 'rejected', 'REJECTED', 'cancelled', 'cancelled_by_driver', 'NO_SHOW'],
      default: 'requested',
    },
    originalFare: { type: Number, required: true },
    currentFare: { type: Number, required: true },
    payment_method: { type: String, enum: ['CASH', 'ONLINE'], default: null },
    payment_status: { type: String, enum: ['UNPAID', 'AWAITING_CONFIRMATION', 'PAID', 'REJECTED'], default: 'UNPAID' },
    payment_proof_url: { type: String, default: null },
    confirmedAt: { type: Date, default: null },
    attendance: { type: String, enum: ['pending', 'boarded', 'no_show'], default: 'pending' },
    review: {
      rating: { type: Number, min: 1, max: 5, default: null },
      comment: { type: String, maxlength: 1000, default: '' },
      submittedAt: { type: Date, default: null },
    },
    passengerReview: {
      rating: { type: Number, min: 1, max: 5, default: null },
      comment: { type: String, maxlength: 1000, default: '' },
      submittedAt: { type: Date, default: null },
    },
    lastOfferBy: { type: String, enum: ['passenger', 'driver'], default: 'passenger' },
    offerHistory: [{
      offeredBy: { type: String, enum: ['passenger', 'driver'], required: true },
      fare: { type: Number, required: true },
      createdAt: { type: Date, default: Date.now },
    }],
    cancelledAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

bookingSchema.index({ rideId: 1, passengerId: 1 }, { unique: true });

module.exports = mongoose.model('Booking', bookingSchema);
