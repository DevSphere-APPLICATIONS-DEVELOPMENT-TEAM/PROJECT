
import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_URL } from "../constants/api";
import BackButton from "../components/BackButton";
import VisualSeatPicker, {
  SEAT_LABELS,
  SeatId,
} from "../components/VisualSeatPicker";
import { formatCountdown, useSeatSocket } from "../hooks/useSeatSocket";
import {
  displayDepartureDate,
  displayDepartureTime,
} from "../utils/departureSchedule";

type RideDetails = {
  _id: string;
  pickup: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  departureAt?: string | null;
  seats: number;
  cost: number;
  driverId: {
    _id?: string;
    name: string;
    matricNumber: string;
    gender: string;
    profilePicture?: string | null;
  };
};

type DriverApplication = {
  vehicleModel: string;
  vehicleColor: string;
  plateNumber: string;
};

export default function RideDetailsScreen() {
  const router = useRouter();
  const { rideId } = useLocalSearchParams<{ rideId: string }>();

  const [ride, setRide] = useState<RideDetails | null>(null);
  const [vehicle, setVehicle] = useState<DriverApplication | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bookingLoading, setBookingLoading] = useState(false);
  const [isBooked, setIsBooked] = useState(false);
  const [bookingStatus, setBookingStatus] = useState("");
  const [requestError, setRequestError] = useState("");
  const [isOwnRide, setIsOwnRide] = useState(false);
  const [currentUserId, setCurrentUserId] = useState("");
  const [selectedSeat, setSelectedSeat] = useState<SeatId | null>(null);

  const {
    activeSeats,
    seatStatuses,
    enabledSeatIds,
    connected,
    loadingSeats,
    actionLoading,
    seatError,
    clearSeatError,
    myHeldSeat,
    myBookedSeat,
    countdownSeconds,
    getSeatRemainingSeconds,
    holdSeat,
    releaseSeat,
    confirmSeat,
  } = useSeatSocket({
    rideId: ride?._id,
    currentUserId,
    enabled: Boolean(ride?._id),
  });

  useEffect(() => {
    if (
      selectedSeat &&
      seatStatuses[selectedSeat] &&
      seatStatuses[selectedSeat] !== "available"
    ) {
      setSelectedSeat(null);
    }
  }, [selectedSeat, seatStatuses]);

  const seatCaptions = useMemo(() => {
    const captions: Partial<Record<SeatId, string>> = {};
    for (const seat of activeSeats) {
      if (seat.status === "held") {
        const isMine =
          currentUserId &&
          seat.userId &&
          String(seat.userId) === String(currentUserId);
        captions[seat.seatId] = isMine ? "Your Hold" : "Pending";
      } else if (
        seat.status === "booked" &&
        currentUserId &&
        seat.userId &&
        String(seat.userId) === String(currentUserId)
      ) {
        captions[seat.seatId] = "Your Seat";
      }
    }
    return captions;
  }, [activeSeats, currentUserId]);

  const driverManagedSeats = useMemo(
    () => activeSeats.filter((seat) => seat.status === "held" || seat.status === "booked"),
    [activeSeats]
  );

  const otherOccupiedSeats = useMemo(
    () =>
      activeSeats.filter((seat) => {
        if (seat.status !== "held" && seat.status !== "booked") return false;
        if (!currentUserId || !seat.userId) return true;
        return String(seat.userId) !== String(currentUserId);
      }),
    [activeSeats, currentUserId]
  );

  useEffect(() => {
    const fetchRideDetails = async () => {
      try {
        const token = await AsyncStorage.getItem("token");

        if (!token) {
          throw new Error("Please log in again.");
        }

        const response = await fetch(
          `${API_URL}/rides/${rideId}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to load ride details.");
        }

        setRide(data.ride);
        setVehicle(data.driverApplication);

        const storedUser = await AsyncStorage.getItem("user");
        if (storedUser) {
          const user = JSON.parse(storedUser);
          const resolvedId = String(user._id || user.id || "");
          setCurrentUserId(resolvedId);
          setIsOwnRide(
            String(data.ride.driverId?._id) === resolvedId
          );
        }

        const bookingResponse = await fetch(
          `${API_URL}/rides/${rideId}/my-booking`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (bookingResponse.ok) {
          const bookingData = await bookingResponse.json();
          setIsBooked(Boolean(bookingData.booking));
          setBookingStatus(bookingData.booking?.status || "");
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to connect to the server."
        );
      } finally {
        setLoading(false);
      }
    };

    if (rideId) {
      fetchRideDetails();
    }
  }, [rideId]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#F28A24" />
        <Text style={styles.loadingText}>Loading ride details...</Text>
      </View>
    );
  }

  if (error || !ride) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.errorTitle}>Unable to Load Ride</Text>
        <Text style={styles.errorText}>
          {error || "Ride not found."}
        </Text>
        <Text
          style={styles.backLink}
          onPress={() => router.back()}
        >
          Go Back
        </Text>
      </View>
    );
  }

  const driver = ride.driverId;

  const handleBookRide = async () => {
    if (isBooked) {
      router.push("/activity" as any);
      return;
    }
    if (!selectedSeat) {
      setRequestError("Select an available seat before sending your request.");
      return;
    }

    try {
      setBookingLoading(true);
      setRequestError("");
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again.");

      const response = await fetch(`${API_URL}/rides/${ride._id}/book`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ seatId: selectedSeat }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to book this ride.");
      }

      setIsBooked(true);
      setBookingStatus("requested");
      setSelectedSeat(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to book this ride.";
      setRequestError(message);
    } finally {
      setBookingLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* Header */}
        <View style={styles.header}>
          <BackButton />
          <Text style={styles.title}>Ride Details</Text>
        </View>

        {/* Driver Profile */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Driver Profile</Text>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`View ${driver?.name || "driver"} profile`}
            style={styles.driverProfile}
            onPress={() => driver?._id && router.push({ pathname: "/user-profile", params: { userId: driver._id, rideId: ride._id } })}
          >
            {driver?.profilePicture ? (
              <Image
                source={{ uri: driver.profilePicture }}
                style={styles.driverImage}
              />
            ) : (
              <View style={styles.driverPlaceholder}>
                <Text style={styles.placeholderText}>👤</Text>
              </View>
            )}

            <View style={styles.driverInfo}>
              <Text style={styles.driverName}>
                {driver?.name || "Campus Ride Driver"}
              </Text>

              <Text style={styles.matricNumber}>
                {driver?.matricNumber || "Student"}
              </Text>

              <View style={styles.verifiedBadge}>
                <Text style={styles.verifiedText}>
                  ✓ Approved Driver
                </Text>
              </View>
              <Text style={styles.viewProfileText}>Tap to view full profile ›</Text>
            </View>
          </TouchableOpacity>

          <View style={styles.divider} />

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Gender</Text>
            <Text style={styles.infoValue}>
              {driver?.gender || "Not provided"}
            </Text>
          </View>
        </View>

        {/* Vehicle Information */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Vehicle Information</Text>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Vehicle Model</Text>
            <Text style={styles.infoValue}>
              {vehicle?.vehicleModel || "Not available"}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Vehicle Colour</Text>
            <Text style={styles.infoValue}>
              {vehicle?.vehicleColor || "Not available"}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Plate Number</Text>
            <Text style={styles.infoValue}>
              {vehicle?.plateNumber || "Not available"}
            </Text>
          </View>
        </View>

        {/* Route Information */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Route Information</Text>

          <View style={styles.routeRow}>
            <View style={styles.routeIcons}>
              <Text style={styles.pickupDot}>●</Text>
              <View style={styles.routeLine} />
              <Text style={styles.destinationDot}>●</Text>
            </View>

            <View style={styles.routeLocations}>
              <View>
                <Text style={styles.infoLabel}>Pickup Location</Text>
                <Text style={styles.locationText}>{ride.pickup}</Text>
              </View>

              <View>
                <Text style={styles.infoLabel}>Destination</Text>
                <Text style={styles.locationText}>
                  {ride.destination}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Departure Information */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Departure Information</Text>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Departure Date</Text>
            <Text style={styles.infoValue}>
              {displayDepartureDate(ride)}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Departure Time</Text>
            <Text style={styles.infoValue}>
              {displayDepartureTime(ride)}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Available Seats</Text>
            <Text style={styles.infoValue}>
              {ride.seats} seats
            </Text>
          </View>

          <View style={styles.priceContainer}>
            <Text style={styles.priceLabel}>Cost Per Person</Text>
            <Text style={styles.priceValue}>
              RM {Number(ride.cost).toFixed(2)}
            </Text>
          </View>
        </View>

        {/* Select Your Seat */}
        <View style={styles.card}>
          <View style={styles.seatCardHeader}>
            <Text style={[styles.sectionTitle, styles.seatSectionTitle]}>
              {isOwnRide ? "Live Seat Map" : "Select Your Seat"}
            </Text>
            <View
              style={[
                styles.connectionBadge,
                connected ? styles.connectionLive : styles.connectionOffline,
              ]}
            >
              <View
                style={[
                  styles.connectionDot,
                  connected ? styles.dotLive : styles.dotOffline,
                ]}
              />
              <Text
                style={[
                  styles.connectionText,
                  connected ? styles.connectionTextLive : styles.connectionTextOffline,
                ]}
              >
                {connected ? "Live" : loadingSeats ? "Syncing..." : "Offline"}
              </Text>
            </View>
          </View>

          <VisualSeatPicker
            maxSeats={ride.seats}
            enabledSeatIds={enabledSeatIds}
            seatStatuses={seatStatuses}
            seatCaptions={seatCaptions}
            selectedSeat={selectedSeat}
            onSelectSeat={(seatId) => {
              clearSeatError();
              setSelectedSeat((current) => (current === seatId ? null : seatId));
            }}
            disabled={isOwnRide || actionLoading || bookingLoading}
            disabledMessage={
              isOwnRide
                ? "You published this ride. Passengers can select the available seats."
                : "Seat selection is temporarily unavailable. Please wait and try again."
            }
          />

          {seatError ? (
            <View style={styles.seatErrorBanner}>
              <Text style={styles.seatErrorText}>{seatError}</Text>
              <TouchableOpacity onPress={clearSeatError}>
                <Text style={styles.seatErrorDismiss}>Dismiss</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {!isOwnRide ? (
            <View style={[styles.seatActionsPanel, styles.passengerLegacySeatActions]}>
              {myHeldSeat ? (
                <View style={styles.myHoldCard}>
                  <View style={styles.myHoldHeader}>
                    <Text style={styles.myHoldTitle}>
                      Held: {SEAT_LABELS[myHeldSeat.seatId]} — Pending Payment
                    </Text>
                    <View style={styles.countdownPill}>
                      <Text style={styles.countdownText}>
                        {formatCountdown(countdownSeconds)}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.myHoldSubtext}>
                    Confirm your seat before the 5-minute hold expires.
                  </Text>
                  <View style={styles.holdButtonRow}>
                    <TouchableOpacity
                      style={[
                        styles.confirmSeatButton,
                        actionLoading && styles.buttonDisabled,
                      ]}
                      disabled={actionLoading}
                      onPress={async () => {
                        const res = await confirmSeat(myHeldSeat.seatId);
                        if (res.ok) setSelectedSeat(null);
                      }}
                    >
                      {actionLoading ? (
                        <ActivityIndicator color="#FFFFFF" size="small" />
                      ) : (
                        <Text style={styles.confirmSeatText}>Confirm Seat</Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.releaseSeatButton,
                        actionLoading && styles.buttonDisabled,
                      ]}
                      disabled={actionLoading}
                      onPress={() => releaseSeat(myHeldSeat.seatId)}
                    >
                      <Text style={styles.releaseSeatText}>Release Hold</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : selectedSeat ? (
                <TouchableOpacity
                  style={[
                    styles.holdSeatButton,
                    actionLoading && styles.buttonDisabled,
                  ]}
                  disabled={actionLoading}
                  onPress={async () => {
                    const res = await holdSeat(selectedSeat);
                    if (res.ok) {
                      setSelectedSeat(null);
                    }
                  }}
                >
                  {actionLoading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.holdSeatButtonText}>
                      Hold {SEAT_LABELS[selectedSeat]} (5 min)
                    </Text>
                  )}
                </TouchableOpacity>
              ) : null}

              {myBookedSeat ? (
                <View style={styles.myBookedCard}>
                  <Text style={styles.myBookedText}>
                    Confirmed Seat: {SEAT_LABELS[myBookedSeat.seatId]} (Booked)
                  </Text>
                </View>
              ) : null}

              {otherOccupiedSeats.length > 0 ? (
                <View style={styles.occupiedList}>
                  {otherOccupiedSeats.map((seat) => (
                    <View key={seat.seatId} style={styles.occupiedRow}>
                      <Text style={styles.occupiedSeatName}>
                        {SEAT_LABELS[seat.seatId]}
                      </Text>
                      <Text
                        style={[
                          styles.occupiedStatus,
                          seat.status === "booked"
                            ? styles.occupiedBooked
                            : styles.occupiedHeld,
                        ]}
                      >
                        {seat.status === "booked"
                          ? "Booked"
                          : "Held — Pending Payment"}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : (
            <View style={styles.seatActionsPanel}>
              <Text style={styles.driverPanelTitle}>
                Seat Holds & Payment Confirmation
              </Text>
              {driverManagedSeats.length === 0 ? (
                <Text style={styles.driverEmptyText}>
                  No seats held or booked yet. Live updates will appear here automatically.
                </Text>
              ) : (
                driverManagedSeats.map((seat) => (
                  <View key={seat.seatId} style={styles.driverSeatRow}>
                    <View style={styles.driverSeatInfo}>
                      <Text style={styles.driverSeatName}>
                        {SEAT_LABELS[seat.seatId]}
                      </Text>
                      <Text
                        style={[
                          styles.driverSeatStatus,
                          seat.status === "booked"
                            ? styles.occupiedBooked
                            : styles.occupiedHeld,
                        ]}
                      >
                        {seat.status === "booked"
                          ? "Booked"
                          : `Held (Pending Payment) · ${formatCountdown(
                              getSeatRemainingSeconds(seat)
                            )}`}
                      </Text>
                    </View>
                    {seat.status === "held" ? (
                      <View style={styles.driverSeatActions}>
                        <TouchableOpacity
                          style={[
                            styles.driverConfirmBtn,
                            actionLoading && styles.buttonDisabled,
                          ]}
                          disabled={actionLoading}
                          onPress={() => confirmSeat(seat.seatId)}
                        >
                          <Text style={styles.driverConfirmText}>
                            Confirm Payment
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.driverReleaseBtn,
                            actionLoading && styles.buttonDisabled,
                          ]}
                          disabled={actionLoading}
                          onPress={() => releaseSeat(seat.seatId)}
                        >
                          <Text style={styles.driverReleaseText}>Release</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </View>
                ))
              )}
            </View>
          )}
        </View>

        <Text style={styles.footerText}>
          Please check the driver and ride information before proceeding.
        </Text>
      </ScrollView>

      {!isOwnRide && (
        <View style={styles.bookingFooter}>
          {!!requestError && <Text style={styles.requestError}>{requestError}</Text>}
          <TouchableOpacity
            style={[styles.bookButton, (bookingLoading || (isBooked && bookingStatus !== "requested" && bookingStatus !== "countered")) && styles.bookButtonDisabled]}
            onPress={handleBookRide}
            disabled={bookingLoading || (!isBooked && ride.seats < 1)}
            accessibilityRole="button"
          >
            {bookingLoading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.bookButtonText}>
                {isBooked
                  ? `${bookingStatus === "booked" ? "Approved" : bookingStatus === "rejected" ? "Rejected" : "Request sent"} — View Activity`
                  : ride.seats < 1
                  ? "No Seats Available"
                  : "Send Ride Request"}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFF9F2",
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 55,
    paddingBottom: 35,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: "#FFF9F2",
    justifyContent: "center",
    alignItems: "center",
    padding: 25,
  },
  loadingText: {
    color: "#888",
    marginTop: 12,
    fontSize: 13,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#333",
  },
  errorText: {
    color: "#888",
    textAlign: "center",
    marginTop: 10,
  },
  backLink: {
    color: "#F28A24",
    fontWeight: "bold",
    marginTop: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 25,
  },
  title: {
    fontSize: 23,
    fontWeight: "bold",
    color: "#292929",
    marginLeft: 12,
  },
  card: {
    backgroundColor: "#FFFFFF",
    padding: 18,
    borderRadius: 15,
    marginBottom: 17,
    borderWidth: 1,
    borderColor: "#F1E7DB",
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 18,
  },
  driverProfile: {
    flexDirection: "row",
    alignItems: "center",
  },
  driverImage: {
    width: 75,
    height: 75,
    borderRadius: 40,
    marginRight: 15,
  },
  driverPlaceholder: {
    width: 75,
    height: 75,
    borderRadius: 40,
    backgroundColor: "#FFF0DD",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 15,
  },
  placeholderText: {
    fontSize: 35,
  },
  driverInfo: {
    flex: 1,
  },
  driverName: {
    fontSize: 17,
    fontWeight: "bold",
    color: "#333",
  },
  viewProfileText: {
    color: "#A15B17",
    fontSize: 10,
    marginTop: 4,
  },
  matricNumber: {
    fontSize: 12,
    color: "#888",
    marginTop: 5,
  },
  verifiedBadge: {
    backgroundColor: "#E8F7E9",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    alignSelf: "flex-start",
    marginTop: 8,
  },
  verifiedText: {
    color: "#329447",
    fontSize: 10,
    fontWeight: "bold",
  },
  divider: {
    height: 1,
    backgroundColor: "#F1E7DB",
    marginVertical: 15,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 15,
  },
  infoLabel: {
    fontSize: 12,
    color: "#999",
  },
  infoValue: {
    fontSize: 13,
    fontWeight: "600",
    color: "#333",
    textAlign: "right",
    flexShrink: 1,
    marginLeft: 10,
  },
  routeRow: {
    flexDirection: "row",
  },
  routeIcons: {
    alignItems: "center",
    width: 20,
    marginRight: 12,
    paddingTop: 3,
  },
  pickupDot: {
    color: "#F28A24",
    fontSize: 12,
  },
  routeLine: {
    width: 2,
    height: 45,
    backgroundColor: "#E6B98F",
    marginVertical: 3,
  },
  destinationDot: {
    color: "#555",
    fontSize: 12,
  },
  routeLocations: {
    flex: 1,
    gap: 25,
  },
  locationText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#333",
    marginTop: 5,
  },
  priceContainer: {
    backgroundColor: "#FFF0DD",
    borderRadius: 10,
    padding: 15,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 5,
  },
  priceLabel: {
    color: "#A65A25",
    fontSize: 13,
    fontWeight: "600",
  },
  priceValue: {
    color: "#F28A24",
    fontSize: 20,
    fontWeight: "bold",
  },
  footerText: {
    fontSize: 11,
    color: "#999",
    textAlign: "center",
    marginTop: 5,
    lineHeight: 17,
  },
  bookingFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#F1E7DB",
  },
  requestError: { color: "#A8322A", fontSize: 12, marginBottom: 9, textAlign: "center" },
  bookButton: {
    height: 48,
    borderRadius: 12,
    backgroundColor: "#F28A24",
    alignItems: "center",
    justifyContent: "center",
  },
  bookButtonDisabled: {
    opacity: 0.65,
  },
  bookButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "bold",
  },
  seatCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  seatSectionTitle: {
    marginBottom: 0,
  },
  connectionBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  connectionLive: {
    backgroundColor: "#ECFDF3",
    borderColor: "#ABEFC6",
  },
  connectionOffline: {
    backgroundColor: "#FFF7ED",
    borderColor: "#FED7AA",
  },
  connectionDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  dotLive: {
    backgroundColor: "#16A34A",
  },
  dotOffline: {
    backgroundColor: "#F59E0B",
  },
  connectionText: {
    fontSize: 11,
    fontWeight: "700",
  },
  connectionTextLive: {
    color: "#15803D",
  },
  connectionTextOffline: {
    color: "#B45309",
  },
  seatErrorBanner: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  seatErrorText: {
    flex: 1,
    color: "#991B1B",
    fontSize: 12,
    fontWeight: "600",
  },
  seatErrorDismiss: {
    color: "#B91C1C",
    fontSize: 12,
    fontWeight: "700",
  },
  seatActionsPanel: {
    marginTop: 14,
    gap: 10,
  },
  passengerLegacySeatActions: { display: "none" },
  holdSeatButton: {
    height: 44,
    borderRadius: 10,
    backgroundColor: "#F28A24",
    alignItems: "center",
    justifyContent: "center",
  },
  holdSeatButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  myHoldCard: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FCD34D",
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  myHoldHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  myHoldTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: "700",
    color: "#92400E",
  },
  countdownPill: {
    backgroundColor: "#FEF3C7",
    borderWidth: 1,
    borderColor: "#F59E0B",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  countdownText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#B45309",
  },
  myHoldSubtext: {
    fontSize: 12,
    color: "#92400E",
  },
  holdButtonRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  confirmSeatButton: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    backgroundColor: "#D97212",
    alignItems: "center",
    justifyContent: "center",
  },
  confirmSeatText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  releaseSeatButton: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#F59E0B",
    alignItems: "center",
    justifyContent: "center",
  },
  releaseSeatText: {
    color: "#92400E",
    fontSize: 13,
    fontWeight: "700",
  },
  myBookedCard: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FCA5A5",
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
  },
  myBookedText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#991B1B",
  },
  occupiedList: {
    borderTopWidth: 1,
    borderTopColor: "#F1E7DB",
    paddingTop: 10,
    gap: 6,
  },
  occupiedRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  occupiedSeatName: {
    fontSize: 12,
    fontWeight: "600",
    color: "#4B4239",
  },
  occupiedStatus: {
    fontSize: 12,
    fontWeight: "700",
  },
  occupiedHeld: {
    color: "#B45309",
  },
  occupiedBooked: {
    color: "#B91C1C",
  },
  driverPanelTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#333333",
  },
  driverEmptyText: {
    fontSize: 12,
    color: "#8A7F74",
  },
  driverSeatRow: {
    backgroundColor: "#FFFBF6",
    borderWidth: 1,
    borderColor: "#EFE4D7",
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  driverSeatInfo: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  driverSeatName: {
    fontSize: 13,
    fontWeight: "700",
    color: "#333333",
  },
  driverSeatStatus: {
    fontSize: 12,
    fontWeight: "700",
  },
  driverSeatActions: {
    flexDirection: "row",
    gap: 8,
  },
  driverConfirmBtn: {
    flex: 1,
    height: 38,
    borderRadius: 8,
    backgroundColor: "#D97212",
    alignItems: "center",
    justifyContent: "center",
  },
  driverConfirmText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  driverReleaseBtn: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DFD3C5",
    alignItems: "center",
    justifyContent: "center",
  },
  driverReleaseText: {
    color: "#6E655D",
    fontSize: 12,
    fontWeight: "700",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
