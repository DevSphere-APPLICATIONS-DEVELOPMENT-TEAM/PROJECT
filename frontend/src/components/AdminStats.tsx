import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { API_URL } from "../constants/api";

const CARDS = [
  ["totalBookings", "Total bookings"],
  ["bookingsToday", "New bookings today"],
  ["ridesToday", "Rides departing today"],
  ["totalRides", "Total rides"],
  ["activeUsers", "Active users (last 7 days)"],
  ["totalUsers", "Registered students"],
] as const;

export default function AdminStats() {
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/admin/stats`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load statistics.");
      setStats(data);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <View>
      <TouchableOpacity onPress={load}><Text style={styles.refresh}>Refresh stats</Text></TouchableOpacity>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!stats ? (!error && <ActivityIndicator size="large" color="#F59E0B" />) : (
        <View style={styles.grid}>
          {CARDS.map(([key, label]) => (
            <View key={key} style={styles.card}>
              <Text style={styles.number}>{stats[key]}</Text>
              <Text style={styles.label}>{label}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  refresh: { color: "#B45309", fontWeight: "bold", marginVertical: 12 },
  error: { color: "#B91C1C", marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginBottom: 18 },
  card: { flexGrow: 1, flexBasis: 140, backgroundColor: "#FFFFFF", padding: 16, borderRadius: 14, borderWidth: 1, borderColor: "#F3E5C8" },
  number: { fontSize: 28, fontWeight: "bold", color: "#292524" },
  label: { fontSize: 13, color: "#57534E", marginTop: 4 },
});
