import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { io, Socket } from "socket.io-client";
import { API_URL, SOCKET_URL } from "../constants/api";
import type { SeatStatus } from "../components/VisualSeatPicker";
import { ALL_SEAT_IDS, type SeatId } from "../constants/seats";

export type SeatLockState = "available" | "held" | "booked";

export type SeatLockInfo = {
  seatId: SeatId;
  status: SeatLockState;
  userId: string | null;
  bookingId: string | null;
  holdExpiresAt: string | null;
};

export type SeatSnapshotPayload = {
  rideId: string;
  enabledSeatIds?: SeatId[];
  seats: Record<SeatId, SeatLockInfo>;
  seatStatuses: Partial<Record<SeatId, SeatStatus>>;
  holdDurationMs?: number;
  serverTime?: string;
  message?: string;
};

export const formatCountdown = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

type UseSeatSocketOptions = {
  rideId?: string;
  currentUserId?: string;
  enabled?: boolean;
};

/**
 * Manages real-time Socket.IO seat locks, local hold countdowns, and seat actions for a ride.
 */
export function useSeatSocket({
  rideId: rawRideId,
  currentUserId,
  enabled = true,
}: UseSeatSocketOptions) {
  // Normalize rideId to prevent empty or whitespace-only room joins
  const rideId = rawRideId?.trim();
  const [seats, setSeats] = useState<Partial<Record<SeatId, SeatLockInfo>>>({});
  const [rawSeatStatuses, setRawSeatStatuses] = useState<
    Partial<Record<SeatId, SeatStatus>>
  >({});
  const [enabledSeatIds, setEnabledSeatIds] = useState<SeatId[] | undefined>(
    undefined
  );
  const [connected, setConnected] = useState(false);
  const [loadingSeats, setLoadingSeats] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [seatError, setSeatError] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());

  const serverOffsetRef = useRef(0);
  const socketRef = useRef<Socket | null>(null);
  const expiredRefreshTriggeredRef = useRef<string | null>(null);

  const applySnapshot = useCallback((payload: SeatSnapshotPayload) => {
    if (!payload || typeof payload !== "object") return;
    if (rideId && payload.rideId && payload.rideId !== rideId) {
      return;
    }

    if (payload.serverTime) {
      const serverMs = new Date(payload.serverTime).getTime();
      if (Number.isFinite(serverMs)) {
        serverOffsetRef.current = serverMs - Date.now();
        setNowMs(Date.now() + serverOffsetRef.current);
      }
    }

    if (payload.seats) {
      setSeats(payload.seats);
    }
    if (payload.seatStatuses) {
      setRawSeatStatuses(payload.seatStatuses);
    }
    if (Array.isArray(payload.enabledSeatIds)) {
      setEnabledSeatIds(payload.enabledSeatIds);
    }
    expiredRefreshTriggeredRef.current = null;
  }, [rideId]);

  const fetchSeats = useCallback(async () => {
    if (!rideId || !enabled) return;

    try {
      setLoadingSeats(true);
      const token = await AsyncStorage.getItem("token");
      if (!token) return;

      const response = await fetch(`${API_URL}/rides/${rideId}/seats`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Unable to load seat availability.");
      }
      applySnapshot(data);
    } catch (err) {
      setSeatError(
        err instanceof Error ? err.message : "Unable to load seat availability."
      );
    } finally {
      setLoadingSeats(false);
    }
  }, [rideId, enabled, applySnapshot]);

  useEffect(() => {
    if (!rideId || !enabled) return;

    let cancelled = false;
    fetchSeats();

    const connectSocket = async () => {
      try {
        const token = await AsyncStorage.getItem("token");
        if (!token || cancelled) return;

        const socket = io(SOCKET_URL, {
          auth: { token },
          transports: ["websocket", "polling"],
          reconnection: true,
        });

        socketRef.current = socket;

        socket.on("connect", () => {
          if (cancelled) return;
          setConnected(true);
          socket.emit("seat:joinRide", { rideId });
          fetchSeats();
        });

        socket.on("disconnect", () => {
          if (!cancelled) setConnected(false);
        });

        socket.on("connect_error", () => {
          if (!cancelled) setConnected(false);
        });

        socket.on("seat:snapshot", (payload: SeatSnapshotPayload) => {
          if (!cancelled) applySnapshot(payload);
        });

        socket.on("seat:updated", (payload: SeatSnapshotPayload) => {
          if (!cancelled) applySnapshot(payload);
        });

        socket.on("seat:error", (payload: { message?: string }) => {
          if (!cancelled && payload?.message) {
            setSeatError(payload.message);
          }
        });
      } catch {
        if (!cancelled) setConnected(false);
      }
    };

    connectSocket();

    return () => {
      cancelled = true;
      setConnected(false);
      const activeSocket = socketRef.current;
      socketRef.current = null;
      if (activeSocket) {
        activeSocket.emit("seat:leaveRide", { rideId });
        activeSocket.removeAllListeners();
        activeSocket.disconnect();
      }
    };
  }, [rideId, enabled, fetchSeats, applySnapshot]);

  const hasAnyHeldSeat = useMemo(
    () => ALL_SEAT_IDS.some((id) => seats[id]?.status === "held"),
    [seats]
  );

  // Tick every second while any seat is held so countdowns and local expiry stay live
  useEffect(() => {
    if (!hasAnyHeldSeat) return;

    const timer = setInterval(() => {
      setNowMs(Date.now() + serverOffsetRef.current);
    }, 1000);

    return () => clearInterval(timer);
  }, [hasAnyHeldSeat]);

  // Normalize seatStatuses locally if a hold has just reached 00:00 before the 30s server sweep
  const seatStatuses = useMemo(() => {
    const result: Partial<Record<SeatId, SeatStatus>> = {};
    for (const seatId of ALL_SEAT_IDS) {
      const baseStatus = rawSeatStatuses[seatId];
      const lock = seats[seatId];

      if (
        baseStatus === "held" &&
        lock?.holdExpiresAt &&
        new Date(lock.holdExpiresAt).getTime() <= nowMs
      ) {
        result[seatId] = "available";
      } else if (baseStatus) {
        result[seatId] = baseStatus;
      }
    }
    return result;
  }, [rawSeatStatuses, seats, nowMs]);

  // Trigger a single background refresh when a held seat crosses 00:00
  useEffect(() => {
    if (!hasAnyHeldSeat) return;

    const expiredKey = ALL_SEAT_IDS.filter((id) => {
      const lock = seats[id];
      return (
        lock?.status === "held" &&
        lock.holdExpiresAt &&
        new Date(lock.holdExpiresAt).getTime() <= nowMs
      );
    }).join(",");

    if (expiredKey && expiredRefreshTriggeredRef.current !== expiredKey) {
      expiredRefreshTriggeredRef.current = expiredKey;
      fetchSeats();
    }
  }, [hasAnyHeldSeat, seats, nowMs, fetchSeats]);

  const activeSeats = useMemo(() => {
    const list: SeatLockInfo[] = [];
    for (const seatId of ALL_SEAT_IDS) {
      const lock = seats[seatId];
      if (!lock) continue;
      if (
        lock.status === "held" &&
        lock.holdExpiresAt &&
        new Date(lock.holdExpiresAt).getTime() <= nowMs
      ) {
        list.push({
          seatId,
          status: "available",
          userId: null,
          bookingId: null,
          holdExpiresAt: null,
        });
      } else {
        list.push(lock);
      }
    }
    return list;
  }, [seats, nowMs]);

  const myHeldSeat = useMemo(() => {
    if (!currentUserId) return null;
    return (
      activeSeats.find(
        (seat) =>
          seat.status === "held" &&
          seat.userId &&
          String(seat.userId) === String(currentUserId)
      ) || null
    );
  }, [activeSeats, currentUserId]);

  const myBookedSeat = useMemo(() => {
    if (!currentUserId) return null;
    return (
      activeSeats.find(
        (seat) =>
          seat.status === "booked" &&
          seat.userId &&
          String(seat.userId) === String(currentUserId)
      ) || null
    );
  }, [activeSeats, currentUserId]);

  const countdownSeconds = useMemo(() => {
    if (!myHeldSeat?.holdExpiresAt) return 0;
    const diffMs = new Date(myHeldSeat.holdExpiresAt).getTime() - nowMs;
    return Math.max(0, Math.ceil(diffMs / 1000));
  }, [myHeldSeat, nowMs]);

  const getSeatRemainingSeconds = useCallback(
    (seat: SeatLockInfo) => {
      if (seat.status !== "held" || !seat.holdExpiresAt) return 0;
      const diffMs = new Date(seat.holdExpiresAt).getTime() - nowMs;
      return Math.max(0, Math.ceil(diffMs / 1000));
    },
    [nowMs]
  );

  const performSeatAction = useCallback(
    async (
      endpoint: "hold" | "release" | "confirm",
      seatId: SeatId
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!rideId) return { ok: false, error: "Missing ride ID." };

      try {
        setActionLoading(true);
        setSeatError("");
        const token = await AsyncStorage.getItem("token");
        if (!token) {
          throw new Error("Please log in again.");
        }

        const response = await fetch(
          `${API_URL}/rides/${rideId}/seats/${endpoint}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ seatId }),
          }
        );

        const data = await response.json();
        if (!response.ok) {
          const message = data.message || "Seat request failed.";
          setSeatError(message);
          await fetchSeats();
          return { ok: false, error: message };
        }

        applySnapshot(data);
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Unable to connect to the server.";
        setSeatError(message);
        return { ok: false, error: message };
      } finally {
        setActionLoading(false);
      }
    },
    [rideId, applySnapshot, fetchSeats]
  );

  const holdSeat = useCallback(
    (seatId: SeatId) => performSeatAction("hold", seatId),
    [performSeatAction]
  );

  const releaseSeat = useCallback(
    (seatId: SeatId) => performSeatAction("release", seatId),
    [performSeatAction]
  );

  const confirmSeat = useCallback(
    (seatId: SeatId) => performSeatAction("confirm", seatId),
    [performSeatAction]
  );

  return {
    seats,
    activeSeats,
    seatStatuses,
    enabledSeatIds,
    connected,
    loadingSeats,
    actionLoading,
    seatError,
    clearSeatError: () => setSeatError(""),
    myHeldSeat,
    myBookedSeat,
    countdownSeconds,
    getSeatRemainingSeconds,
    fetchSeats,
    holdSeat,
    releaseSeat,
    confirmSeat,
  };
}
