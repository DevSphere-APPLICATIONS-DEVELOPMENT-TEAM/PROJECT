
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Modal,
} from "react-native";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import BackButton from "../components/BackButton";
import DeparturePicker from "../components/DeparturePicker";
import LocationSearch, {
  LocationResult,
} from "../components/LocationSearch";
import {
  buildDepartureDate,
  isFutureDeparture,
  toDisplayDate,
  toDisplayTime,
} from "../utils/departureSchedule";
import { API_URL } from "../constants/api";
import CampusMapPicker from "../components/CampusMapPicker";
import {
  MAX_PASSENGER_SEATS,
  MIN_PASSENGER_SEATS,
  clampPassengerSeats,
  isValidPassengerSeatCount,
} from "../constants/seats";

export default function PublishRide() {
  const router = useRouter();

  const [driverStatus, setDriverStatus] = useState("not_registered");
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [pickup, setPickup] = useState("");
  const [destination, setDestination] = useState("");
  const [mapVisible, setMapVisible] = useState(false);

  const [selectedPickup, setSelectedPickup] =
    useState<LocationResult | null>(null);

  const [selectedDestination, setSelectedDestination] =
    useState<LocationResult | null>(null);

  const resolveLocationText = (location: LocationResult) =>
  location.name && location.name !== "Unknown location"
    ? location.name
    : location.address;
  const [depDate, setDepDate] = useState(""); // YYYY-MM-DD from picker
  const [depTime, setDepTime] = useState(""); // HH:mm from picker
  const [seats, setSeats] = useState(String(MIN_PASSENGER_SEATS));
  const [cost, setCost] = useState("10.00");
  const [femalePassengersOnly, setFemalePassengersOnly] = useState(false);
  const [successModalVisible, setSuccessModalVisible] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  

  /** Show submission and server feedback inline, without interrupting the form. */
  const showAlert = (title: string, message: string) => {
    setErrorBanner(title ? `${title}: ${message}` : message);
  };

  // Check driver application status
  useEffect(() => {
    const checkDriverStatus = async () => {
      try {
        const token = await AsyncStorage.getItem("token");

        if (!token) {
          setDriverStatus("not_registered");
          return;
        }

        const response = await fetch(
          `${API_URL}/drivers/my-application`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const data = await response.json();

        if (response.ok && data.application) {
          setDriverStatus(data.application.status);
        } else {
          setDriverStatus("not_registered");
        }
      } catch (error) {
        console.log("Driver status error:", error);
        setDriverStatus("not_registered");
      } finally {
        setLoading(false);
      }
    };

    checkDriverStatus();
  }, []);

  // Publish ride to MongoDB
  const handlePublish = async () => {
    if (publishing) return;
    setErrorBanner("");
    setFieldErrors({});

    const missing: Record<string, string> = {};
    if (!pickup.trim()) missing.pickup = "Enter a pickup location.";
    if (!destination.trim()) missing.destination = "Enter a destination.";
    if (!depDate) missing.date = "Choose a departure date.";
    if (!depTime) missing.time = "Choose a departure time.";
    if (!seats.trim()) missing.seats = "Enter the available seats.";
    if (!cost.trim()) missing.cost = "Enter the cost per passenger.";
    if (Object.keys(missing).length) {
      setFieldErrors(missing);
      return;
    }

    if (pickup.trim().toLowerCase() === destination.trim().toLowerCase()) {
      setFieldErrors({ destination: "Choose a destination different from pickup." });
      return;
    }

    const departureDateObj = buildDepartureDate(depDate, depTime);
    if (!departureDateObj) {
      setFieldErrors({ date: "Choose a valid date and time." });
      return;
    }

    if (!isFutureDeparture(departureDateObj)) {
      setFieldErrors({ date: "Departure must be in the future." });
      return;
    }

    if (!isValidPassengerSeatCount(Number(seats))) {
      setFieldErrors({ seats: `Available seats must be a whole number between ${MIN_PASSENGER_SEATS} and ${MAX_PASSENGER_SEATS}.` });
      return;
    }

    if (!Number.isFinite(Number(cost)) || Number(cost) < 0) {
      setFieldErrors({ cost: "Enter a valid cost of RM 0 or more." });
      return;
    }

    try {
      setPublishing(true);

      const token = await AsyncStorage.getItem("token");

      if (!token) {
        showAlert("Login Required", "Please log in again.");
        router.replace("/login");
        return;
      }

      const response = await fetch(`${API_URL}/rides`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          pickup: pickup.trim(),
          destination: destination.trim(),
          departureDate: toDisplayDate(depDate),
          departureTime: toDisplayTime(depTime),
          departureAt: departureDateObj!.toISOString(),
          seats: Number(seats),
          cost: Number(cost),
          femalePassengersOnly,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        showAlert(
          "Unable to Publish",
          data.message || "Something went wrong. Please try again."
        );
        return;
      }

      setSuccessModalVisible(true);

    } catch (error) {
      console.error("Publish ride error:", error);
      showAlert(
        "Connection Error",
        "Unable to connect to the server. Please try again."
      );
    } finally {
      setPublishing(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF781F" />
        <Text style={styles.loadingText}>
          Checking driver status...
        </Text>
      </View>
    );
  }

  // Non-driver, pending or rejected driver
  if (driverStatus !== "approved") {
    const isPending = driverStatus === "pending";
    const isRejected = driverStatus === "rejected";

    return (
      <View style={styles.container}>
        <View style={styles.noticeContent}>
          <View style={styles.header}>
            <BackButton />
            <View style={styles.headerText}>
              <Text style={styles.title}>Publish a Ride</Text>
              <Text style={styles.subtitle}>
                Share your journey with UTM students
              </Text>
            </View>
          </View>

          <View style={styles.noticeCard}>
            <Text style={styles.noticeIcon}>🚗</Text>

            <Text style={styles.noticeTitle}>
              {isPending
                ? "Application Under Review"
                : isRejected
                ? "Application Rejected"
                : "Become a CampusRide Driver"}
            </Text>

            <Text style={styles.noticeText}>
              {isPending
                ? "Your driver registration is being reviewed. You can publish rides once your application is approved."
                : isRejected
                ? "Your driver registration was rejected. You can submit another application."
                : "Want to share your journey with other UTM students? Register as a driver to start publishing rides."}
            </Text>

            {!isPending && (
              <TouchableOpacity
                style={styles.publishButton}
                onPress={() => router.push("/manage-profile")}
              >
                <Text style={styles.publishButtonText}>
                  {isRejected ? "Register Again" : "Register as Driver"}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    );
  }

  // Approved driver: show Publish Ride form
  const seatCount = clampPassengerSeats(seats);
  const canDecrementSeats = seatCount > MIN_PASSENGER_SEATS;
  const canIncrementSeats = seatCount < MAX_PASSENGER_SEATS;
  const changeSeats = (delta: number) => {
    setSeats(String(clampPassengerSeats(seatCount + delta)));
    setFieldErrors((current) => ({ ...current, seats: "" }));
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <BackButton />
          <View style={styles.headerText}>
            <Text style={styles.title}>Publish a Ride</Text>
            <Text style={styles.subtitle}>
              Share your journey with UTM students
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={() => router.push("/my-trips" as any)}
        >
          <Text style={styles.myTripsLink}>
            My Trips: update trip status ›
          </Text>
        </TouchableOpacity>

        <Text style={styles.sectionTitle}>Route Information</Text>

        <TouchableOpacity style={styles.mapSelectionButton} onPress={() => setMapVisible(true)} accessibilityRole="button">
          <Text style={styles.mapSelectionIcon}>⌖</Text>
          <View style={styles.mapSelectionCopy}><Text style={styles.mapSelectionTitle}>Choose stops on map</Text><Text style={styles.mapSelectionHint}>Pick pickup and destination virtual stops</Text></View>
          <Text style={styles.mapSelectionArrow}>›</Text>
        </TouchableOpacity>

        <LocationSearch
          label="Pickup Location"
          value={pickup}
          placeholder="Search pickup location"
          error={fieldErrors.pickup}
          onChangeText={(text) => {
            setPickup(text);
            setSelectedPickup(null);
            setFieldErrors((current) => ({ ...current, pickup: "" }));
          }}
          onSelect={(location) => {
            setPickup(resolveLocationText(location));
            setSelectedPickup(location);
          }}
        />

        <CampusMapPicker
          visible={mapVisible}
          pickup={pickup}
          destination={destination}
          onClose={() => setMapVisible(false)}
          onConfirm={(pickupStop, destinationStop) => {
            setPickup(pickupStop.name);
            setDestination(destinationStop.name);
            setSelectedPickup(null);
            setSelectedDestination(null);
            setFieldErrors((current) => ({ ...current, pickup: "", destination: "" }));
          }}
        />

        <LocationSearch
          label="Destination"
          value={destination}
          placeholder="Search destination"
          error={fieldErrors.destination}
          onChangeText={(text) => {
            setDestination(text);
            setSelectedDestination(null);
            setFieldErrors((current) => ({ ...current, destination: "" }));
          }}
          onSelect={(location) => {
            setDestination(resolveLocationText(location));
            setSelectedDestination(location);
          }}
        />

        <Text style={styles.sectionTitle}>
          Departure Information
        </Text>

        <View style={styles.inputCard}>
          <DeparturePicker
            dateValue={depDate}
            timeValue={depTime}
            onDateChange={(value) => { setDepDate(value); setFieldErrors((current) => ({ ...current, date: "" })); }}
            onTimeChange={(value) => { setDepTime(value); setFieldErrors((current) => ({ ...current, time: "" })); }}
          />
          {!!(fieldErrors.date || fieldErrors.time) && <Text style={styles.fieldError}>{fieldErrors.date || fieldErrors.time}</Text>}
        </View>

        <Text style={styles.sectionTitle}>Available Seats</Text>

        <View style={styles.inputCard}>
          <View style={styles.seatRow}>
            <View style={styles.seatInfo}>
              <Text style={styles.seatLabel}>Number of passengers</Text>
            </View>

            <View style={styles.seatButtons}>
              <TouchableOpacity
                style={[styles.seatButton, !canDecrementSeats && styles.seatButtonDisabled]}
                disabled={!canDecrementSeats}
                accessibilityRole="button"
                accessibilityLabel="Decrease available seats"
                accessibilityState={{ disabled: !canDecrementSeats }}
                onPress={() => changeSeats(-1)}
              >
                <Text style={[styles.seatButtonText, !canDecrementSeats && styles.seatButtonTextDisabled]}>−</Text>
              </TouchableOpacity>

              <Text style={styles.seatNumber}>{seatCount}</Text>
              
              <TouchableOpacity
                style={[styles.seatButton, !canIncrementSeats && styles.seatButtonDisabled]}
                disabled={!canIncrementSeats}
                accessibilityRole="button"
                accessibilityLabel="Increase available seats"
                accessibilityState={{ disabled: !canIncrementSeats }}
                onPress={() => changeSeats(1)}
              >
                <Text style={[styles.seatButtonText, !canIncrementSeats && styles.seatButtonTextDisabled]}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
          <Text style={styles.seatHelper}>
            1–11 passenger seats (excluding driver). Only offer seats with seatbelts.
          </Text>
          <Text style={styles.seatCategory}>1–4: Sedan · 5–7: SUV/MPV · 8–11: Van</Text>
          {!!fieldErrors.seats && <Text style={styles.fieldError}>{fieldErrors.seats}</Text>}
        </View>

        <Text style={styles.sectionTitle}>Passenger Preference</Text>

        <View style={styles.inputCard}>
          <View style={styles.preferenceRow}>
            <View style={styles.preferenceInfo}>
              <Text style={styles.seatLabel}>Female passengers only</Text>
              <Text style={styles.preferenceHint}>
                Only female passengers should book this ride.
              </Text>
            </View>

            <TouchableOpacity
              accessibilityRole="switch"
              accessibilityState={{ checked: femalePassengersOnly }}
              accessibilityLabel="Female passengers only"
              style={[
                styles.preferenceToggle,
                femalePassengersOnly && styles.preferenceToggleActive,
              ]}
              onPress={() =>
                setFemalePassengersOnly((current) => !current)
              }
            >
              <View
                style={[
                  styles.preferenceToggleKnob,
                  femalePassengersOnly && styles.preferenceToggleKnobActive,
                ]}
              />
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Cost Information</Text>

        <View style={styles.costCard}>
          <Text style={styles.costLabel}>
            Estimated Cost per Passenger
          </Text>

          <View style={styles.costInputRow}>
            <Text style={styles.currency}>RM</Text>
            <TextInput
              style={styles.costInput}
              placeholder="10.00"
              placeholderTextColor="#999"
              keyboardType="decimal-pad"
              value={cost}
              onChangeText={(value) => { setCost(value); setFieldErrors((current) => ({ ...current, cost: "" })); }}
            />
          </View>
          {!!fieldErrors.cost && <Text style={styles.fieldError}>{fieldErrors.cost}</Text>}
        </View>

        {!!errorBanner && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errorBanner}</Text>
            <TouchableOpacity onPress={() => setErrorBanner("")}>
              <Text style={styles.errorDismiss}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.publishButton,
            publishing && styles.disabledButton,
          ]}
          onPress={handlePublish}
          activeOpacity={0.85}
          disabled={publishing}
        >
          {publishing ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.publishButtonText}>
              Publish Ride
            </Text>
          )}
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={successModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSuccessModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
            <View style={styles.successModal}>
            <View style={styles.successIconContainer}>
                <Text style={styles.successIcon}>✓</Text>
            </View>

            <Text style={styles.successTitle}>Ride Published!</Text>

            <Text style={styles.successMessage}>
                Your ride has been successfully published and is now
                available for UTM students to book.
            </Text>

            <TouchableOpacity
                style={styles.successButton}
                onPress={() => {
                setSuccessModalVisible(false);
                router.replace("/dashboard");
                }}
            >
                <Text style={styles.successButtonText}>Back to Home</Text>
            </TouchableOpacity>
            </View>
        </View>
    </Modal>
      
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFE6D5",
  },

  loadingContainer: {
    flex: 1,
    backgroundColor: "#FFE6D5",
    alignItems: "center",
    justifyContent: "center",
  },

  loadingText: {
    marginTop: 12,
    color: "#777",
    fontSize: 13,
  },

  scrollView: {
    flex: 1,
  },

  content: {
    paddingHorizontal: 20,
    paddingTop: 25,
    paddingBottom: 40,
  },

  noticeContent: {
    paddingHorizontal: 20,
    paddingTop: 25,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 35,
    gap: 12,
  },

  headerText: {
    flex: 1,
  },

  title: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#222",
  },

  subtitle: {
    fontSize: 11,
    color: "#666",
    marginTop: 2,
  },

  myTripsLink: {
    color: "#FF781F",
    fontSize: 13,
    fontWeight: "bold",
    marginBottom: 10,
  },

  sectionTitle: {
    fontSize: 12,
    color: "#777",
    marginBottom: 8,
    marginTop: 12,
  },

  inputCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    marginBottom: 15,
    zIndex: 100,
    elevation: 10,
    overflow: "visible",
  },

  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 43,
    paddingHorizontal: 8,
  },

  inputIcon: {
    width: 27,
    fontSize: 15,
  },

  input: {
    flex: 1,
    fontSize: 11,
    color: "#333",
    paddingVertical: 10,
  },

  separator: {
    height: 1,
    backgroundColor: "#E5DCD6",
    marginLeft: 9,
  },
  seatRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 35,
  },

  seatInfo: {
    flex: 1,
  },

  seatLabel: {
    fontSize: 12,
    color: "#999",
  },

  seatNumber: {
    fontSize: 17,
    fontWeight: "bold",
    color: "#333",
    marginTop: 4,
  },

  seatButtons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 15,
  },

  preferenceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  preferenceInfo: {
    flex: 1,
    paddingRight: 12,
  },

  preferenceHint: {
    color: "#888",
    fontSize: 10,
    marginTop: 4,
  },

  preferenceToggle: {
    width: 46,
    height: 27,
    borderRadius: 14,
    padding: 3,
    justifyContent: "center",
    backgroundColor: "#D6D6D6",
  },

  preferenceToggleActive: {
    backgroundColor: "#FF781F",
  },

  preferenceToggleKnob: {
    width: 21,
    height: 21,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    alignSelf: "flex-start",
  },

  preferenceToggleKnobActive: {
    alignSelf: "flex-end",
  },

  seatButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#FFF0E5",
    alignItems: "center",
    justifyContent: "center",
  },

  seatButtonText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#FF781F",
  },

  seatButtonDisabled: {
    backgroundColor: "#F4EFEB",
    opacity: 0.55,
  },

  seatButtonTextDisabled: {
    color: "#B8ADA4",
  },

  seatHelper: {
    fontSize: 10,
    color: "#A15B17",
    marginTop: 10,
    lineHeight: 15,
  },

  seatCategory: {
    alignSelf: "flex-start",
    fontSize: 10,
    fontWeight: "600",
    color: "#8A6A50",
    backgroundColor: "#FFF0E5",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 6,
    overflow: "hidden",
  },
  costCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 18,
  },

  costLabel: {
    fontSize: 12,
    color: "#999",
  },

  costInputRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
  },

  currency: {
    fontSize: 12,
    color: "#999",
    marginRight: 5,
  },

  costInput: {
    flex: 1,
    fontSize: 12,
    color: "#333",
    paddingVertical: 4,
  },

  publishButton: {
    backgroundColor: "#FF781F",
    minHeight: 48,
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 5,
  },

  publishButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "bold",
  },

  disabledButton: {
    opacity: 0.6,
  },

  noticeCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 25,
    alignItems: "center",
    marginTop: 30,
  },

  noticeIcon: {
    fontSize: 45,
    marginBottom: 15,
  },

  noticeTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#333",
    textAlign: "center",
  },

  noticeText: {
    fontSize: 13,
    color: "#777",
    textAlign: "center",
    lineHeight: 21,
    marginTop: 12,
    marginBottom: 20,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 25,
  },

  successModal: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 25,
    alignItems: "center",
  },

  successIconContainer: {
    width: 65,
    height: 65,
    borderRadius: 35,
    backgroundColor: "#FFF0E5",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 15,
  },

  successIcon: {
    fontSize: 38,
    fontWeight: "bold",
    color: "#FF781F",
 },

  successTitle: {
    fontSize: 19,
    fontWeight: "bold",
    color: "#222",
    marginBottom: 10,
 },

  successMessage: {
    fontSize: 12,
    color: "#777",
    textAlign: "center",
    lineHeight: 19,
    marginBottom: 22,
 },

  successButton: {
    width: "100%",
    height: 44,
    backgroundColor: "#FF781F",
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },

  successButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "bold",
  },

  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FEE2E2",
    borderWidth: 1,
    borderColor: "#FCA5A5",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },

  errorBannerText: {
    flex: 1,
    color: "#B91C1C",
    fontSize: 12,
    fontWeight: "600",
    marginRight: 8,
  },
  fieldError: {
    color: "#D92D20",
    fontSize: 11,
    marginTop: 5,
  },
  mapSelectionButton: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 60, marginBottom: 15, padding: 11, borderRadius: 12, backgroundColor: "#FFF8F0", borderWidth: 1, borderColor: "#F2D5B5" },
  mapSelectionIcon: { width: 38, height: 38, borderRadius: 12, overflow: "hidden", textAlign: "center", textAlignVertical: "center", backgroundColor: "#FFE7CC", color: "#A15B17", fontSize: 24 },
  mapSelectionCopy: { flex: 1, minWidth: 0 },
  mapSelectionTitle: { fontSize: 13, fontWeight: "bold", color: "#8C4C12" },
  mapSelectionHint: { fontSize: 10, color: "#8A8177", marginTop: 3 },
  mapSelectionArrow: { fontSize: 24, color: "#A15B17", paddingHorizontal: 6 },

  errorDismiss: {
    color: "#B91C1C",
    fontSize: 14,
    fontWeight: "bold",
    paddingHorizontal: 4,
  },
});
