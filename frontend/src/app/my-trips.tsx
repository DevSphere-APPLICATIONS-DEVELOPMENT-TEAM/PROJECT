import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useFocusEffect } from "expo-router";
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
        trips.map((trip) => {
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
            </View>
          );
        })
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
  button: {
    backgroundColor: "#FF781F",
    height: 44,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
  },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "bold" },
});
