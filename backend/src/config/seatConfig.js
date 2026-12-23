// Shared passenger seat rules (driver seat is never counted).
const MIN_PASSENGER_SEATS = 1;
const MAX_PASSENGER_SEATS = 11;

// Priority order used to enable seats for a ride capacity of N.
// The first 4 entries MUST stay unchanged for backward compatibility with 1–4 seat rides.
// Must match frontend/src/constants/seats.ts DEFAULT_SEAT_ORDER.
const DEFAULT_SEAT_ORDER = [
  'front_left',
  'rear_left',
  'rear_right',
  'rear_middle',
  'third_left',
  'third_right',
  'third_middle',
  'fourth_left',
  'fourth_right',
  'fourth_middle',
  'front_middle',
];

// Allowlist of every valid seat ID (legacy 4 seats first, then extended seats).
const SEAT_IDS = [
  'front_left',
  'rear_left',
  'rear_middle',
  'rear_right',
  'third_left',
  'third_right',
  'third_middle',
  'fourth_left',
  'fourth_right',
  'fourth_middle',
  'front_middle',
];

const SEAT_CAPACITY_ERROR = `Available seats must be a whole number between ${MIN_PASSENGER_SEATS} and ${MAX_PASSENGER_SEATS}.`;

/**
 * Strictly parses a seat capacity from user input.
 * Accepts finite integers (or plain integer strings) in 1..11; returns null otherwise.
 */
const parseSeatCapacity = (value) => {
  let parsed;
  if (typeof value === 'number') {
    parsed = value;
  } else if (typeof value === 'string' && /^\s*\d+\s*$/.test(value)) {
    parsed = Number(value);
  } else {
    return null;
  }

  if (
    !Number.isInteger(parsed) ||
    parsed < MIN_PASSENGER_SEATS ||
    parsed > MAX_PASSENGER_SEATS
  ) {
    return null;
  }
  return parsed;
};

/**
 * Leniently normalizes stored (possibly legacy/corrupted) seat counts to 0..11.
 * Non-numeric, negative or zero values become 0; values above 11 become 11.
 */
const clampSeatCount = (value) => {
  if (value === null || value === undefined || typeof value === 'boolean') return 0;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(MAX_PASSENGER_SEATS, Math.floor(parsed)));
};

module.exports = {
  MIN_PASSENGER_SEATS,
  MAX_PASSENGER_SEATS,
  DEFAULT_SEAT_ORDER,
  SEAT_IDS,
  SEAT_CAPACITY_ERROR,
  parseSeatCapacity,
  clampSeatCount,
};
