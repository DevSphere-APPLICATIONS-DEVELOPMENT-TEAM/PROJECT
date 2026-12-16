import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NavBar from "../components/NavBar";
import { API_URL } from "../constants/api";
import {
  displayDepartureDate,
  displayDepartureTime,
} from "../utils/departureSchedule";

type BookedRide = {
  _id: string;
  pickup: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  departureAt?: string | null;
  cost: number;
  driverId?: { name?: string } | null;
};

type Booking = {
  _id: string;
  rideId: BookedRide | null;
};

export default function ActivityScreen() {
  const router = useRouter();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancellingRideId, setCancellingRideId] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again to view your bookings.");

      const response = await fetch(`${API_URL}/rides/my-bookings`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Unable to load your bookings.");
      }
      setBookings(data.bookings || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load your bookings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadBookings();
    }, [loadBookings])
  );

  const cancelBooking = async (rideId: string) => {
    try {
      setCancellingRideId(rideId);
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again.");

      const response = await fetch(`${API_URL}/rides/${rideId}/book`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Unable to cancel this booking.");
      }
      setBookings((current) =>
        current.filter((booking) => booking.rideId?._id !== rideId)
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to cancel this booking.";
      if (Platform.OS === "web") window.alert(message);
      else Alert.alert("Cancellation failed", message);
    } finally {
      setCancellingRideId(null);
    }
  };

  const confirmCancel = (rideId: string) => {
    if (Platform.OS === "web") {
      if (window.confirm("Cancel your booking for this ride?")) {
        cancelBooking(rideId);
      }
      return;
    }

    Alert.alert("Cancel booking?", "This will release your seat for another passenger.", [
      { text: "Keep booking", style: "cancel" },
      { text: "Cancel booking", style: "destructive", onPress: () => cancelBooking(rideId) },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.header}>
          <Text style={styles.title}>Activity</Text>
          <Text style={styles.subtitle}>Your booked rides</Text>
        </View>

        {loading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator size="large" color="#F28A24" />
            <Text style={styles.stateText}>Loading your bookings...</Text>
          </View>
        ) : error ? (
          <View style={styles.stateCard}>
            <Text style={styles.emptyTitle}>Unable to load bookings</Text>
            <Text style={styles.stateText}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={loadBookings}>
              <Text style={styles.retryText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : bookings.length === 0 ? (
          <View style={styles.stateCard}>
            <Text style={styles.emptyIcon}>◷</Text>
            <Text style={styles.emptyTitle}>No booked rides yet</Text>
            <Text style={styles.stateText}>
              Rides you book will appear here. You can cancel a booking from this page.
            </Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => router.push("/search-rides" as any)}
            >
              <Text style={styles.retryText}>Find a Ride</Text>
            </TouchableOpacity>
          </View>
        ) : (
          bookings.map((booking) => {
            const ride = booking.rideId;
            if (!ride) return null;

            return (
              <View key={booking._id} style={styles.bookingCard}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>Ride booking</Text>
                  <Text style={styles.bookedBadge}>Booked</Text>
                </View>
                <Text style={styles.route}>
                  {ride.pickup} <Text style={styles.arrow}>→</Text> {ride.destination}
                </Text>
                <Text style={styles.detail}>
                  {displayDepartureDate(ride)} · {displayDepartureTime(ride)}
                </Text>
                <View style={styles.infoRow}>
                  <Text style={styles.detail}>
                    Driver: {ride.driverId?.name || "Campus Ride Driver"}
                  </Text>
                  <Text style={styles.cost}>RM {Number(ride.cost).toFixed(2)}</Text>
                </View>
                <View style={styles.actions}>
                  <TouchableOpacity
                    style={styles.detailsButton}
                    onPress={() =>
                      router.push({
                        pathname: "/ride-details",
                        params: { rideId: ride._id },
                      })
                    }
                  >
                    <Text style={styles.detailsText}>Ride Details</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.cancelButton}
                    disabled={cancellingRideId !== null}
                    onPress={() => confirmCancel(ride._id)}
                  >
                    {cancellingRideId === ride._id ? (
                      <ActivityIndicator color="#B42318" />
                    ) : (
                      <Text style={styles.cancelText}>Cancel Booking</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
      <NavBar active="activity" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFF9F2" },
  content: { paddingHorizontal: 20, paddingTop: 50, paddingBottom: 25, flexGrow: 1 },
  header: { marginBottom: 20 },
  title: { fontSize: 25, fontWeight: "bold", color: "#292929" },
  subtitle: { fontSize: 13, color: "#888", marginTop: 4 },
  stateCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#F1E7DB",
    padding: 24,
    alignItems: "center",
    marginTop: 20,
  },
  stateText: { color: "#888", fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 9 },
  emptyIcon: { color: "#F28A24", fontSize: 34, marginBottom: 8 },
  emptyTitle: { color: "#333", fontSize: 15, fontWeight: "bold", textAlign: "center" },
  retryButton: { backgroundColor: "#F28A24", borderRadius: 9, paddingHorizontal: 20, paddingVertical: 10, marginTop: 15 },
  retryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "bold" },
  bookingCard: { backgroundColor: "#FFFFFF", borderRadius: 15, borderWidth: 1, borderColor: "#F1E7DB", padding: 16, marginBottom: 14 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  cardTitle: { fontSize: 13, fontWeight: "bold", color: "#333" },
  bookedBadge: { color: "#287D3C", backgroundColor: "#E8F7E9", paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12, fontSize: 10, fontWeight: "bold" },
  route: { fontSize: 15, fontWeight: "bold", color: "#333" },
  arrow: { color: "#F28A24" },
  detail: { fontSize: 11, color: "#888", marginTop: 7 },
  infoRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 5 },
  cost: { fontSize: 13, fontWeight: "bold", color: "#F28A24" },
  actions: { flexDirection: "row", gap: 9, marginTop: 15 },
  detailsButton: { flex: 1, borderWidth: 1, borderColor: "#F28A24", borderRadius: 9, paddingVertical: 10, alignItems: "center" },
  detailsText: { color: "#B45E14", fontSize: 11, fontWeight: "bold" },
  cancelButton: { flex: 1, borderWidth: 1, borderColor: "#F4B4AE", backgroundColor: "#FFF5F4", borderRadius: 9, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  cancelText: { color: "#B42318", fontSize: 11, fontWeight: "bold" },
});
