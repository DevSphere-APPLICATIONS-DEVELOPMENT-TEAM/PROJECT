import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Href, useFocusEffect, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NavBar from "../components/NavBar";
import CampusMapPicker, { MapMode, MapStop } from "../components/CampusMapPicker";
import { API_URL } from "../constants/api";
import { displayDepartureDate, displayDepartureTime } from "../utils/departureSchedule";

type Ride = {
  _id: string;
  pickup: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  departureAt?: string | null;
  status: string;
  tripStatus?: string;
};

type Booking = { _id: string; status: string; rideId: Ride | null };
type User = { name?: string; profilePicture?: string | null; matricNumber?: string };
type UpcomingTrip = Ride & { mode: "booked" | "driving" };

function getDeparture(ride: Ride): Date | null {
  if (ride.departureAt) {
    const value = new Date(ride.departureAt);
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const dateParts = ride.departureDate.split("/");
  const timeMatch = ride.departureTime.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (dateParts.length !== 3 || !timeMatch) return null;
  const [day, month, year] = dateParts;
  let hour = Number(timeMatch[1]) % 12;
  if (timeMatch[3].toUpperCase() === "PM") hour += 12;
  const value = new Date(`${year}-${month}-${day}T${String(hour).padStart(2, "0")}:${timeMatch[2]}:00+08:00`);
  return Number.isNaN(value.getTime()) ? null : value;
}

function getInitials(name?: string) {
  const words = (name || "Student").trim().split(/\s+/).filter(Boolean);
  return words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase() : (words[0]?.slice(0, 2) || "S").toUpperCase();
}

function countdown(departure: Date, now: number) {
  const minutes = Math.max(0, Math.ceil((departure.getTime() - now) / 60000));
  if (minutes < 60) return `Leaves in ${minutes} min`;
  if (minutes < 1440) return `Leaves in ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  const days = Math.floor(minutes / 1440);
  return days === 1 ? "Leaves tomorrow" : `Leaves in ${days} days`;
}

export default function HomeScreen() {
  const router = useRouter();
  const [nearestTrip, setNearestTrip] = useState<UpcomingTrip | null>(null);
  const [activeTrip, setActiveTrip] = useState<UpcomingTrip | null>(null);
  const [loadingTrip, setLoadingTrip] = useState(true);
  const [tripError, setTripError] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [destinationMapVisible, setDestinationMapVisible] = useState(false);
  const [mapMode, setMapMode] = useState<MapMode>("campus");

  const loadDashboard = useCallback(async () => {
    setLoadingTrip(true);
    setTripError("");
    try {
      const [token, savedUser, savedImage] = await Promise.all([
        AsyncStorage.getItem("token"),
        AsyncStorage.getItem("user"),
        AsyncStorage.getItem("profileImage"),
      ]);
      if (savedUser) {
        const parsed = JSON.parse(savedUser) as User;
        const nextUser = { ...parsed, profilePicture: parsed.profilePicture || savedImage || null };
        setUser(nextUser);
        setAvatarFailed(false);
      }
      if (!token) {
        setNearestTrip(null);
        return;
      }

      const headers = { Authorization: `Bearer ${token}` };
      const [bookingResponse, ridesResponse] = await Promise.all([
        fetch(`${API_URL}/rides/my-bookings`, { headers }),
        fetch(`${API_URL}/rides/my-rides`, { headers }),
      ]);
      if (!bookingResponse.ok && !ridesResponse.ok) throw new Error("Trip information is unavailable.");
      const [bookingData, ridesData] = await Promise.all([
        bookingResponse.json().catch(() => ({})),
        ridesResponse.json().catch(() => ({})),
      ]);
      const candidates: UpcomingTrip[] = [];
      const activeCandidates: UpcomingTrip[] = [];

      if (bookingResponse.ok) {
        (Array.isArray(bookingData.bookings) ? bookingData.bookings as Booking[] : []).forEach((booking) => {
          if (!booking.rideId || booking.rideId.status !== "approved") return;
          if (booking.status === "IN_PROGRESS" || booking.rideId.tripStatus === "en_route") activeCandidates.push({ ...booking.rideId, mode: "booked" });
          else if (["booked", "CONFIRMED"].includes(booking.status)) candidates.push({ ...booking.rideId, mode: "booked" });
        });
      }
      if (ridesResponse.ok) {
        (Array.isArray(ridesData.rides) ? ridesData.rides as Ride[] : []).filter((ride) => ride.status === "approved").forEach((ride) => {
          if (ride.tripStatus === "en_route") activeCandidates.push({ ...ride, mode: "driving" });
          else candidates.push({ ...ride, mode: "driving" });
        });
      }
      setActiveTrip(activeCandidates[0] || null);

      const futureTrips = candidates
        .map((trip) => ({ trip, departure: getDeparture(trip) }))
        .filter((item): item is { trip: UpcomingTrip; departure: Date } => !!item.departure && item.departure.getTime() > Date.now())
        .sort((a, b) => a.departure.getTime() - b.departure.getTime());
      setNearestTrip(futureTrips[0]?.trip || null);
    } catch (error) {
      console.log("Unable to load dashboard data:", error);
      setNearestTrip(null);
      setActiveTrip(null);
      setTripError("We couldn’t load your trips. Check your connection and try again.");
    } finally {
      setLoadingTrip(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { loadDashboard(); }, [loadDashboard]));
  const departure = useMemo(() => nearestTrip ? getDeparture(nearestTrip) : null, [nearestTrip]);

  useEffect(() => {
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (departure && departure.getTime() <= current) loadDashboard();
    }, 60_000);
    return () => clearInterval(timer);
  }, [departure, loadDashboard]);
  const openDestinationMap = (mode: MapMode) => {
    setMapMode(mode);
    setDestinationMapVisible(true);
  };
  const openWomenOnly = () => router.push({ pathname: "/search-rides", params: { femaleOnly: "true" } } as Href);
  const openTripDetails = () => {
    if (nearestTrip) router.push({ pathname: "/ride-details", params: { rideId: nearestTrip._id } } as Href);
  };

  return (
    <View style={styles.screen}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <Image source={require("../../assets/images/logoicon.png")} style={styles.logo} resizeMode="cover" />
            <View style={styles.brandText}><Text style={styles.brandName}>Campus Ride</Text><Text style={styles.tagline}>Your campus, shared.</Text></View>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open your profile" style={styles.avatarButton} onPress={() => router.push("/profile" as Href)}>
            {user?.profilePicture && !avatarFailed ? (
              <Image source={{ uri: user.profilePicture }} style={styles.avatarImage} onError={() => setAvatarFailed(true)} />
            ) : (
              <View style={styles.avatarFallback}><Text style={styles.avatarText}>{getInitials(user?.name)}</Text></View>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.welcome}>Plan your next trip</Text>
        <TouchableOpacity style={styles.searchCard} onPress={() => openDestinationMap("campus")} accessibilityRole="button">
          <View style={styles.searchLeading}><Text style={styles.searchLeadingIcon}>⌕</Text></View>
          <View style={styles.searchCopy}><Text style={styles.searchPrompt}>Where do you want to go?</Text><Text style={styles.searchLabel}>Choose campus pickup and drop-off stops</Text></View>
          <View style={styles.searchArrow}><Text style={styles.arrowText}>▦</Text></View>
        </TouchableOpacity>

        <View style={styles.shortcutGrid}>
          <TouchableOpacity style={styles.shortcut} onPress={() => openDestinationMap("long-distance")} accessibilityRole="button"><View style={[styles.shortcutIcon, styles.longDistanceIcon]}><Text style={styles.iconText}>⌖</Text></View><Text style={styles.shortcutLabel}>Long Distance</Text></TouchableOpacity>
          <TouchableOpacity style={styles.shortcut} onPress={openWomenOnly} accessibilityRole="button"><View style={[styles.shortcutIcon, styles.womenIcon]}><Text style={styles.iconText}>♀</Text></View><Text style={styles.shortcutLabel}>Women-only</Text></TouchableOpacity>
          <TouchableOpacity style={styles.shortcut} onPress={() => router.push("/publish-ride" as Href)} accessibilityRole="button"><View style={styles.shortcutIcon}><Text style={styles.iconText}>＋</Text></View><Text style={styles.shortcutLabel}>Offer a Ride</Text></TouchableOpacity>
          <TouchableOpacity style={styles.shortcut} onPress={() => router.push("/ride-requests" as Href)} accessibilityRole="button"><View style={styles.shortcutIcon}><Text style={styles.iconText}>↗</Text></View><Text style={styles.shortcutLabel}>Ride Requests</Text></TouchableOpacity>
        </View>

        <View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>Nearest upcoming trip</Text><Text style={styles.sectionSubtitle}>Your next departure</Text></View><TouchableOpacity style={styles.activityLink} onPress={() => router.push("/activity" as Href)}><Text style={styles.seeAll}>Activity ›</Text></TouchableOpacity></View>

        {loadingTrip ? (
          <View style={styles.stateCard}><ActivityIndicator color="#F28A24" /></View>
        ) : tripError ? (
          <View style={styles.emptyCard}><Text style={styles.emptyText}>{tripError}</Text><TouchableOpacity style={styles.findButton} onPress={loadDashboard} accessibilityRole="button"><Text style={styles.findButtonText}>Try again</Text></TouchableOpacity></View>
        ) : nearestTrip && departure ? (
          <View style={styles.tripCard}>
            <View style={styles.tripCardTop}><Text style={styles.tripMode}>{nearestTrip.mode === "driving" ? "You’re driving" : "You’re booked"}</Text><Text style={styles.countdown}>{countdown(departure, now)}</Text></View>
            <View style={styles.destinationBlock}><Text style={styles.destinationLabel}>DESTINATION</Text><Text style={styles.destination} numberOfLines={2}>{nearestTrip.destination}</Text></View>
            <Text style={styles.routeText} numberOfLines={2}>{nearestTrip.pickup}  →  {nearestTrip.destination}</Text>
            <View style={styles.tripFooter}><View style={styles.departureInfo}><Text style={styles.tripDate}>{displayDepartureDate(nearestTrip)}</Text><Text style={styles.tripTime}>{displayDepartureTime(nearestTrip)}</Text></View><TouchableOpacity style={styles.detailsButton} onPress={openTripDetails} accessibilityRole="button"><Text style={styles.detailsButtonText}>View details</Text><Text style={styles.detailsArrow}>›</Text></TouchableOpacity></View>
          </View>
        ) : (
          <View style={styles.emptyCard}><View style={styles.emptyIcon}><Text style={styles.emptyIconText}>◷</Text></View><Text style={styles.emptyTitle}>No upcoming trips scheduled</Text><Text style={styles.emptyText}>Your next booked or published ride will appear here.</Text><TouchableOpacity style={styles.findButton} onPress={() => router.push("/search-rides" as Href)} accessibilityRole="button"><Text style={styles.findButtonText}>Find a Ride</Text></TouchableOpacity></View>
        )}
      </ScrollView>
      <CampusMapPicker
        visible={destinationMapVisible}
        initialMode={mapMode}
        onClose={() => setDestinationMapVisible(false)}
        onConfirm={(pickup: MapStop, destination: MapStop, mode?: MapMode) => {
          setDestinationMapVisible(false);
          router.push({
            pathname: "/search-rides",
            params: {
              pickup: pickup.name,
              destination: destination.name,
              pickupLat: String(pickup.lat),
              pickupLng: String(pickup.lng),
              destinationLat: String(destination.lat),
              destinationLng: String(destination.lng),
              mode: (mode || pickup.mode || mapMode) === "long-distance" ? "long_distance" : "campus",
            },
          } as Href);
        }}
      />
      {activeTrip && <TouchableOpacity style={styles.activeTripWindow} onPress={() => router.push({ pathname: "/ride-details", params: { rideId: activeTrip._id } } as Href)} accessibilityRole="button">
        <View style={styles.activeTripIndicator} />
        <View style={styles.activeTripCopy}><Text style={styles.activeTripTitle}>Trip in progress · {activeTrip.mode === "driving" ? "You’re driving" : "You’re riding"}</Text><Text style={styles.activeTripRoute} numberOfLines={1}>{activeTrip.pickup} → {activeTrip.destination}</Text></View>
        <Text style={styles.activeTripAction}>Open ›</Text>
      </TouchableOpacity>}
      <NavBar active="home" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFF9F2", minWidth: 0 },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: 20, paddingTop: 40, paddingBottom: 110 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 24 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1, minWidth: 0 },
  logo: { width: 44, height: 44, borderRadius: 12, flexShrink: 0 },
  brandText: { flexShrink: 1 },
  brandName: { fontSize: 19, fontWeight: "900", color: "#F28A24" },
  tagline: { fontSize: 11, color: "#7d756d", marginTop: 1 },
  avatarButton: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 24 },
  avatarImage: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#fff0dd" },
  avatarFallback: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#fff0dd", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#f1d7b9" },
  avatarText: { fontSize: 13, fontWeight: "bold", color: "#a15b17" },
  welcome: { fontSize: 23, fontWeight: "bold", color: "#292929", marginBottom: 13 },
  searchCard: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#f0e4d8", borderRadius: 20, paddingHorizontal: 15, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 18, minHeight: 78, shadowColor: "#70451e", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  searchLeading: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#fff5e9", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  searchLeadingIcon: { fontSize: 25, lineHeight: 29, color: "#a15b17", fontWeight: "600" },
  searchCopy: { flex: 1, minWidth: 0 },
  searchLabel: { fontSize: 11, color: "#81776d", marginTop: 4 },
  searchPrompt: { fontSize: 15, color: "#342d26", fontWeight: "700", flexShrink: 1 },
  searchArrow: { width: 42, height: 42, borderRadius: 14, backgroundColor: "#F28A24", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  arrowText: { fontSize: 22, lineHeight: 26, color: "#fff" },
  shortcutGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 25 },
  shortcut: { flexBasis: "47%", flexGrow: 1, minWidth: 120, minHeight: 94, backgroundColor: "#fff", borderColor: "#eee5dc", borderWidth: 1, borderRadius: 14, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 6, paddingVertical: 10 },
  shortcutIcon: { height: 40, width: 40, borderRadius: 13, backgroundColor: "#fff1df", alignItems: "center", justifyContent: "center" },
  womenIcon: { backgroundColor: "#fff0f4" },
  longDistanceIcon: { backgroundColor: "#eaf3ff" },
  iconText: { fontSize: 21, color: "#a65e15", fontWeight: "bold" },
  shortcutLabel: { fontSize: 12, fontWeight: "bold", color: "#413b36", textAlign: "center" },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 11 },
  sectionTitle: { fontSize: 18, fontWeight: "bold", color: "#292929" },
  sectionSubtitle: { fontSize: 12, color: "#888", marginTop: 3 },
  activityLink: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  seeAll: { fontSize: 12, color: "#a15b17", fontWeight: "bold" },
  stateCard: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#eee5dc", borderRadius: 14, minHeight: 112, alignItems: "center", justifyContent: "center" },
  tripCard: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#efd7bd", borderRadius: 16, padding: 16, marginBottom: 12, shadowColor: "#5b3512", shadowOpacity: 0.05, shadowRadius: 10, elevation: 1 },
  tripCardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 },
  tripMode: { fontSize: 11, fontWeight: "bold", color: "#896240", backgroundColor: "#fff5e9", paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12 },
  countdown: { fontSize: 12, fontWeight: "bold", color: "#24733b" },
  destinationBlock: { marginTop: 16 },
  destinationLabel: { fontSize: 10, fontWeight: "bold", letterSpacing: 1, color: "#9a8e82" },
  destination: { fontSize: 22, lineHeight: 28, fontWeight: "bold", color: "#292929", marginTop: 3 },
  routeText: { fontSize: 13, color: "#71665b", marginTop: 5 },
  tripFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginTop: 15, paddingTop: 13, borderTopWidth: 1, borderTopColor: "#f2eee8" },
  departureInfo: { flex: 1, minWidth: 125 },
  tripDate: { fontSize: 13, fontWeight: "600", color: "#403930" },
  tripTime: { fontSize: 12, color: "#7b7065", marginTop: 2 },
  detailsButton: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#F28A24", borderRadius: 10, paddingHorizontal: 14 },
  activeTripWindow: { position: "absolute", left: 14, right: 14, bottom: 82, zIndex: 50, elevation: 8, minHeight: 68, borderRadius: 15, borderWidth: 1, borderColor: "#F1E7DB", backgroundColor: "#FFFFFF", flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 13, shadowColor: "#70451E", shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  activeTripIndicator: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#F28A24" },
  activeTripCopy: { flex: 1, minWidth: 0 },
  activeTripTitle: { fontSize: 12, fontWeight: "800", color: "#A15B17" },
  activeTripRoute: { marginTop: 4, fontSize: 11, color: "#71665B" },
  activeTripAction: { fontSize: 12, fontWeight: "800", color: "#F28A24" },
  detailsButtonText: { fontSize: 12, color: "#fff", fontWeight: "bold" },
  detailsArrow: { fontSize: 18, color: "#fff", marginTop: -2 },
  emptyCard: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#eee5dc", borderRadius: 15, padding: 20, alignItems: "center" },
  emptyIcon: { width: 42, height: 42, borderRadius: 15, backgroundColor: "#fff1df", alignItems: "center", justifyContent: "center", marginBottom: 10 },
  emptyIconText: { color: "#a15b17", fontSize: 22 },
  emptyTitle: { fontSize: 15, fontWeight: "bold", color: "#39332d", textAlign: "center" },
  emptyText: { fontSize: 12, color: "#888", textAlign: "center", marginTop: 5, lineHeight: 18 },
  findButton: { minHeight: 44, backgroundColor: "#F28A24", borderRadius: 9, paddingVertical: 11, paddingHorizontal: 18, marginTop: 14, justifyContent: "center" },
  findButtonText: { fontSize: 12, color: "#fff", fontWeight: "bold" },
});
