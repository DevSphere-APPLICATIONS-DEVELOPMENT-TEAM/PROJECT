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
  status: string;
  driverId?: { _id?: string; name?: string } | null;
};

type Booking = {
  _id: string;
  status: "booked" | "cancelled_by_driver";
  rideId: BookedRide | null;
};

type PublishedRide = {
  _id: string;
  pickup: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  departureAt?: string | null;
  cost: number;
  seats: number;
  status: string;
  tripStatus?: string;
};

export default function ActivityScreen() {
  const router = useRouter();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [publishedRides, setPublishedRides] = useState<PublishedRide[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancellingRideId, setCancellingRideId] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again to view your bookings.");

      const headers = { Authorization: `Bearer ${token}` };
      const [bookingResponse, ridesResponse] = await Promise.all([
        fetch(`${API_URL}/rides/my-bookings`, { headers }),
        fetch(`${API_URL}/rides/my-rides`, { headers }),
      ]);
      const [bookingData, ridesData] = await Promise.all([
        bookingResponse.json(),
        ridesResponse.json(),
      ]);
      if (!bookingResponse.ok) {
        throw new Error(bookingData.message || "Unable to load booked rides.");
      }
      if (!ridesResponse.ok) {
        throw new Error(ridesData.message || "Unable to load published rides.");
      }
      setBookings(bookingData.bookings || []);
      setPublishedRides(ridesData.rides || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load your rides.");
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

  const cancelPublishedRide = async (rideId: string) => {
    try {
      setCancellingRideId(rideId);
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again.");
      const response = await fetch(`${API_URL}/rides/${rideId}/cancel`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to cancel this ride.");
      await loadBookings();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to cancel this ride.";
      if (Platform.OS === "web") window.alert(message);
      else Alert.alert("Cancellation failed", message);
    } finally {
      setCancellingRideId(null);
    }
  };

  const confirmCancelPublishedRide = (rideId: string) => {
    const message = "Passengers with an active booking will see a cancellation update in their Activity.";
    if (Platform.OS === "web") {
      if (window.confirm(`Cancel this published ride?\n\n${message}`)) {
        cancelPublishedRide(rideId);
      }
      return;
    }
    Alert.alert("Cancel published ride?", message, [
      { text: "Keep ride", style: "cancel" },
      { text: "Cancel ride", style: "destructive", onPress: () => cancelPublishedRide(rideId) },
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
          <Text style={styles.subtitle}>Manage your booked and published rides</Text>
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
        ) : (
          <>
            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Booked rides</Text>
              <Text style={styles.sectionCaption}>Rides you booked as a passenger</Text>
            </View>
            {bookings.length === 0 ? (
              <View style={styles.emptySection}>
                <Text style={styles.stateText}>No booked rides yet.</Text>
                <TouchableOpacity style={styles.inlineLink} onPress={() => router.push("/search-rides" as any)}>
                  <Text style={styles.inlineLinkText}>Find a ride</Text>
                </TouchableOpacity>
              </View>
            ) : bookings.map((booking) => {
              const ride = booking.rideId;
              if (!ride) return null;
              const cancelledByDriver = booking.status === "cancelled_by_driver" || ride.status === "cancelled";
              const isActive = !cancelledByDriver && ride.status === "approved";
              return (
                <View key={booking._id} style={styles.bookingCard}>
                  <View style={styles.cardTop}>
                    <Text style={styles.cardTitle}>Passenger booking</Text>
                    <Text style={[styles.bookedBadge, cancelledByDriver && styles.cancelledBadge]}>
                      {cancelledByDriver ? "Cancelled by driver" : ride.status === "completed" ? "Completed" : "Booked"}
                    </Text>
                  </View>
                  <Text style={styles.route}>{ride.pickup} <Text style={styles.arrow}>→</Text> {ride.destination}</Text>
                  <Text style={styles.detail}>{displayDepartureDate(ride)} · {displayDepartureTime(ride)}</Text>
                  <View style={styles.infoRow}>
                    <TouchableOpacity onPress={() => ride.driverId?._id && router.push({ pathname: "/user-profile", params: { userId: ride.driverId._id, rideId: ride._id } })}>
                      <Text style={[styles.detail, styles.profileLink]}>Driver: {ride.driverId?.name || "Campus Ride Driver"} · View profile</Text>
                    </TouchableOpacity>
                    <Text style={styles.cost}>RM {Number(ride.cost).toFixed(2)}</Text>
                  </View>
                  {cancelledByDriver && <Text style={styles.cancelNotice}>The driver cancelled this ride. Your booking is no longer active.</Text>}
                  {isActive && <View style={styles.actions}>
                    <TouchableOpacity style={styles.detailsButton} onPress={() => router.push({ pathname: "/ride-details", params: { rideId: ride._id } })}>
                      <Text style={styles.detailsText}>Ride Details</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.cancelButton} disabled={cancellingRideId !== null} onPress={() => confirmCancel(ride._id)}>
                      {cancellingRideId === ride._id ? <ActivityIndicator color="#B42318" /> : <Text style={styles.cancelText}>Cancel Booking</Text>}
                    </TouchableOpacity>
                  </View>}
                  {cancelledByDriver && <TouchableOpacity style={styles.detailsButton} onPress={() => router.push("/search-rides" as any)}><Text style={styles.detailsText}>Find another ride</Text></TouchableOpacity>}
                </View>
              );
            })}

            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Published rides</Text>
              <Text style={styles.sectionCaption}>Rides you published as a driver</Text>
            </View>
            {publishedRides.length === 0 ? (
              <View style={styles.emptySection}><Text style={styles.stateText}>You haven’t published any rides.</Text></View>
            ) : publishedRides.map((ride) => (
              <View key={ride._id} style={styles.bookingCard}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>Published ride</Text>
                  <Text style={[styles.bookedBadge, ride.status === "cancelled" && styles.cancelledBadge]}>
                    {ride.status === "cancelled" ? "Cancelled" : ride.status === "completed" ? "Completed" : ride.tripStatus === "en_route" ? "En route" : ride.tripStatus === "arrived" ? "Arrived" : "Upcoming"}
                  </Text>
                </View>
                <Text style={styles.route}>{ride.pickup} <Text style={styles.arrow}>→</Text> {ride.destination}</Text>
                <Text style={styles.detail}>{displayDepartureDate(ride)} · {displayDepartureTime(ride)}</Text>
                <View style={styles.infoRow}>
                  <Text style={styles.detail}>{ride.seats} seats available</Text>
                  <Text style={styles.cost}>RM {Number(ride.cost).toFixed(2)} / person</Text>
                </View>
                {ride.status === "approved" && <TouchableOpacity style={[styles.cancelButton, styles.cancelPublishedButton]} disabled={cancellingRideId !== null} onPress={() => confirmCancelPublishedRide(ride._id)}>
                  {cancellingRideId === ride._id ? <ActivityIndicator color="#B42318" /> : <Text style={styles.cancelText}>Cancel Published Ride</Text>}
                </TouchableOpacity>}
              </View>
            ))}
          </>
        )}
      </ScrollView>
      <NavBar active="activity" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFF9F2" },
  content: { paddingHorizontal: 20, paddingTop: 50, paddingBottom: 105, flexGrow: 1 },
  header: { marginBottom: 20 },
  sectionHeading: { marginTop: 20, marginBottom: 9 },
  sectionTitle: { fontSize: 17, fontWeight: "bold", color: "#292929" },
  sectionCaption: { fontSize: 11, color: "#888", marginTop: 3 },
  profileLink: { color: "#A15B17", textDecorationLine: "underline" },
  emptySection: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 16, borderWidth: 1, borderColor: "#F1E7DB" },
  inlineLink: { alignSelf: "flex-start", marginTop: 7 },
  inlineLinkText: { color: "#B45E14", fontSize: 12, fontWeight: "bold" },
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
  cancelledBadge: { color: "#A8322A", backgroundColor: "#FFF0EE" },
  cancelNotice: { marginTop: 12, padding: 10, borderRadius: 9, backgroundColor: "#FFF4F2", color: "#923B34", fontSize: 11, lineHeight: 16 },
  route: { fontSize: 15, fontWeight: "bold", color: "#333" },
  arrow: { color: "#F28A24" },
  detail: { fontSize: 11, color: "#888", marginTop: 7 },
  infoRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 5 },
  cost: { fontSize: 13, fontWeight: "bold", color: "#F28A24" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 9, marginTop: 15 },
  detailsButton: { flex: 1, minWidth: 128, minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: "#F28A24", borderRadius: 9, paddingVertical: 10, alignItems: "center" },
  detailsText: { color: "#B45E14", fontSize: 11, fontWeight: "bold" },
  cancelButton: { flex: 1, minWidth: 128, minHeight: 44, borderWidth: 1, borderColor: "#F4B4AE", backgroundColor: "#FFF5F4", borderRadius: 9, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  cancelText: { color: "#B42318", fontSize: 11, fontWeight: "bold" },
  cancelPublishedButton: { marginTop: 13, paddingVertical: 11, alignItems: "center", justifyContent: "center" },
});
