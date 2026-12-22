import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useFocusEffect } from "expo-router";
import * as Location from "expo-location";
import AsyncStorage from "@react-native-async-storage/async-storage";
import BackButton from "../components/BackButton";
import { API_URL } from "../constants/api";

type Trip = {
  _id: string;
  pickup: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  status: string;
  tripStatus?: string;
};

const LABELS: Record<string, string> = {
  not_started: "Not started",
  en_route: "En Route",
  arrived: "Arrived",
  completed: "Completed",
};

const NEXT_STEP: Record<string, { value: string; button: string }> = {
  not_started: { value: "en_route", button: "Start Trip" },
  en_route: { value: "arrived", button: "Arrived" },
  arrived: { value: "completed", button: "Complete Trip" },
};

export default function MyTrips() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [gpsNotice, setGpsNotice] = useState("");

  useEffect(() => {
    const activeTrip = trips.find((trip) => trip.status === "approved" && trip.tripStatus === "en_route");
    if (!activeTrip) { setGpsNotice(""); return; }
    let subscription: Location.LocationSubscription | null = null;
    let stopped = false;
    const shareLocation = async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted) { setGpsNotice("Allow location access to share live trip location."); return; }
        subscription = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 10000, distanceInterval: 20 }, async ({ coords }) => {
          if (stopped) return;
          const token = await AsyncStorage.getItem("token");
          if (!token) return;
          try {
            const response = await fetch(`${API_URL}/rides/${activeTrip._id}/live-location`, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ latitude: coords.latitude, longitude: coords.longitude }) });
            setGpsNotice(response.ok ? "Live location is being shared with confirmed passengers." : "Live location is temporarily unavailable.");
          } catch { setGpsNotice("Live location is temporarily unavailable."); }
        });
      } catch { setGpsNotice("Could not start live location sharing."); }
    };
    shareLocation();
    return () => { stopped = true; subscription?.remove(); };
  }, [trips]);

  const loadTrips = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/rides/my-rides`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load your trips.");
      }

      setTrips(data.rides || []);
    } catch (error) {
      Alert.alert(
        "Error",
        error instanceof Error ? error.message : "Unable to load your trips."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadTrips();
    }, [loadTrips])
  );

  const updateStatus = async (id: string, tripStatus: string) => {
    try {
      setUpdatingId(id);
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/rides/${id}/trip-status`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ tripStatus }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to update trip status.");
      }

      await loadTrips();
    } catch (error) {
      Alert.alert(
        "Error",
        error instanceof Error ? error.message : "Unable to update trip status."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const cancelTrip = async (id: string) => {
    try {
      setCancellingId(id);
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/rides/${id}/cancel`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Unable to cancel this trip.");
      }
      await loadTrips();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to cancel this trip.";
      if (Platform.OS === "web") window.alert(message);
      else Alert.alert("Cancellation failed", message);
    } finally {
      setCancellingId(null);
    }
  };

  const confirmCancelTrip = (id: string) => {
    const message = "Passengers with an active booking will see a cancellation update in Activity.";
    if (Platform.OS === "web") {
      if (window.confirm(`Cancel this ride?\n\n${message}`)) cancelTrip(id);
      return;
    }
    Alert.alert("Cancel this ride?", message, [
      { text: "Keep ride", style: "cancel" },
      { text: "Cancel ride", style: "destructive", onPress: () => cancelTrip(id) },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <BackButton />
        <Text style={styles.title}>My Trips</Text>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#FF781F" />
      ) : trips.length === 0 ? (
        <Text style={styles.detail}>You have not published any rides yet.</Text>
      ) : (
        <>{!!gpsNotice && <Text style={styles.gpsNotice}>{gpsNotice}</Text>}{trips.map((trip) => {
          const current = trip.tripStatus || "not_started";
          const next = trip.status === "approved" ? NEXT_STEP[current] : null;

          return (
            <View style={styles.card} key={trip._id}>
              <Text style={styles.route}>
                {trip.pickup} → {trip.destination}
              </Text>
              <Text style={styles.detail}>
                {trip.departureDate}, {trip.departureTime}
              </Text>
              <Text style={styles.status}>
                {trip.status === "cancelled" ? "Cancelled" : LABELS[current]}
              </Text>

              {next && (
                <TouchableOpacity
                  style={styles.button}
                  disabled={updatingId !== null}
                  onPress={() => updateStatus(trip._id, next.value)}
                >
                  {updatingId === trip._id ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.buttonText}>{next.button}</Text>
                  )}
                </TouchableOpacity>
              )}

              {trip.status === "approved" && (
                <TouchableOpacity
                  style={styles.cancelButton}
                  disabled={cancellingId !== null || updatingId !== null}
                  onPress={() => confirmCancelTrip(trip._id)}
                >
                  {cancellingId === trip._id ? (
                    <ActivityIndicator color="#B42318" />
                  ) : (
                    <Text style={styles.cancelButtonText}>Cancel ride</Text>
                  )}
                </TouchableOpacity>
              )}
            </View>
          );
        })}</>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFE6D5" },
  content: { paddingHorizontal: 20, paddingTop: 25, paddingBottom: 40 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 25 },
  title: { fontSize: 18, fontWeight: "bold", color: "#222" },
  card: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 16, marginBottom: 14 },
  route: { fontSize: 14, fontWeight: "bold", color: "#333" },
  detail: { fontSize: 12, color: "#777", marginTop: 4 },
  status: { fontSize: 13, fontWeight: "bold", color: "#FF781F", marginTop: 10 },
  gpsNotice: { marginBottom: 14, color: "#356B49", fontSize: 12, backgroundColor: "#EAF7EE", padding: 11, borderRadius: 9 },
  button: {
    backgroundColor: "#FF781F",
    height: 44,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
  },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "bold" },
  cancelButton: {
    height: 42,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 9,
    borderWidth: 1,
    borderColor: "#E7B6B1",
    backgroundColor: "#FFF7F6",
  },
  cancelButtonText: { color: "#A8322A", fontSize: 12, fontWeight: "bold" },
});
