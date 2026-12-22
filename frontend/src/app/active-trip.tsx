import React, { useCallback, useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import BackButton from "../components/BackButton";
import { API_URL } from "../constants/api";

type LiveLocation = { latitude: number; longitude: number; updatedAt: string } | null;

export default function ActiveTripScreen() {
  const { rideId, pickup, destination } = useLocalSearchParams<{ rideId: string; pickup?: string; destination?: string }>();
  const [location, setLocation] = useState<LiveLocation>(null);
  const [tripStatus, setTripStatus] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const loadLocation = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again.");
      const response = await fetch(`${API_URL}/rides/${rideId}/live-location`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load live trip location.");
      setLocation(data.liveLocation?.latitude != null ? data.liveLocation : null);
      setTripStatus(data.tripStatus || "");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to load live trip location.");
    } finally { setLoading(false); }
  }, [rideId]);

  useFocusEffect(useCallback(() => { loadLocation(); const timer = setInterval(loadLocation, 10000); return () => clearInterval(timer); }, [loadLocation]));

  const openMap = () => {
    if (!location) return;
    Linking.openURL(`https://www.openstreetmap.org/?mlat=${location.latitude}&mlon=${location.longitude}#map=16/${location.latitude}/${location.longitude}`);
  };

  return <View style={styles.screen}>
    <View style={styles.header}><BackButton /><Text style={styles.title}>Active trip</Text></View>
    <Text style={styles.route}>{pickup || "Pickup"} → {destination || "Destination"}</Text>
    <Text style={styles.status}>Trip status: {tripStatus || "Connecting"}</Text>
    {loading ? <ActivityIndicator color="#F28A24" style={styles.loader} /> : location ? <><Text style={styles.location}>Driver location updated {new Date(location.updatedAt).toLocaleTimeString()}</Text><TouchableOpacity style={styles.mapLink} onPress={openMap}><Text style={styles.mapLinkText}>View live location on OpenStreetMap</Text></TouchableOpacity></> : <Text style={styles.muted}>Waiting for the driver to share GPS location.</Text>}
    {!!message && <Text style={styles.message}>{message}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFF9F2", paddingHorizontal: 20, paddingTop: 30 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontSize: 20, fontWeight: "800", color: "#292929" },
  route: { fontSize: 16, color: "#333", fontWeight: "700", marginTop: 28 },
  status: { fontSize: 12, color: "#8A5A25", marginTop: 7 },
  loader: { marginVertical: 25 },
  location: { fontSize: 12, color: "#477353", marginTop: 18 },
  mapLink: { alignSelf: "flex-start", backgroundColor: "#EAF7EE", borderRadius: 10, padding: 12, marginTop: 10 },
  mapLinkText: { color: "#24693E", fontWeight: "700", fontSize: 12 },
  muted: { color: "#777", fontSize: 12, marginTop: 18 },
  message: { color: "#685542", fontSize: 12, marginTop: 12 },
});
