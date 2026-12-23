// Shared passenger seat rules (driver seat is never counted).
// Must match backend/src/config/seatConfig.js.
export const MIN_PASSENGER_SEATS = 1;
export const MAX_PASSENGER_SEATS = 11;

export type SeatId =
  | "front_left"
  | "rear_left"
  | "rear_middle"
  | "rear_right"
  | "third_left"
  | "third_right"
  | "third_middle"
  | "fourth_left"
  | "fourth_right"
  | "fourth_middle"
  | "front_middle";

/** Every valid seat ID (legacy 4 seats first, then extended seats). */
export const ALL_SEAT_IDS: SeatId[] = [
  "front_left",
  "rear_left",
  "rear_middle",
  "rear_right",
  "third_left",
  "third_right",
  "third_middle",
  "fourth_left",
  "fourth_right",
  "fourth_middle",
  "front_middle",
];

/**
 * Priority order used to enable seats for a ride capacity of N.
 * The first 4 entries must stay unchanged for 1–4 seat ride compatibility.
 */
export const DEFAULT_SEAT_ORDER: SeatId[] = [
  "front_left",
  "rear_left",
  "rear_right",
  "rear_middle",
  "third_left",
  "third_right",
  "third_middle",
  "fourth_left",
  "fourth_right",
  "fourth_middle",
  "front_middle",
];

export const SEAT_LABELS: Record<SeatId, string> = {
  front_left: "Front Left",
  front_middle: "Front Middle",
  rear_left: "Rear Left",
  rear_middle: "Rear Middle",
  rear_right: "Rear Right",
  third_left: "Row 3 Left",
  third_middle: "Row 3 Middle",
  third_right: "Row 3 Right",
  fourth_left: "Row 4 Left",
  fourth_middle: "Row 4 Middle",
  fourth_right: "Row 4 Right",
};

export const isSeatId = (value: unknown): value is SeatId =>
  typeof value === "string" && (ALL_SEAT_IDS as string[]).includes(value);

/** Human-readable label for any seat ID, never raw snake_case. */
export const getSeatLabel = (seatId?: string | null): string => {
  if (isSeatId(seatId)) return SEAT_LABELS[seatId];
  return "Seat";
};

/** Normalizes stored/legacy seat counts to 0..11 (invalid → 0, >11 → 11). */
export const clampSeatCount = (value: unknown): number => {
  if (value === null || value === undefined || typeof value === "boolean") return 0;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(MAX_PASSENGER_SEATS, Math.floor(parsed)));
};

/** Clamps a driver's offered seat count to a whole number in 1..11. */
export const clampPassengerSeats = (value: unknown): number =>
  Math.max(MIN_PASSENGER_SEATS, clampSeatCount(value));

/** Strict check used before submitting a new ride. */
export const isValidPassengerSeatCount = (value: unknown): boolean =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= MIN_PASSENGER_SEATS &&
  value <= MAX_PASSENGER_SEATS;
