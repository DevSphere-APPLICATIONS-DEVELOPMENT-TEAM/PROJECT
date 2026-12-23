import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import BackButton from "../components/BackButton";
import NavBar from "../components/NavBar";
import { API_URL } from "../constants/api";

type PublicUser = {
  _id: string;
  name: string;
  matricNumber?: string;
  gender?: string | null;
  profilePicture?: string | null;
  isDriver?: boolean;
  createdAt?: string;
  completed_rides?: number;
};

type DriverApplication = {
  vehicleModel?: string;
  vehicleColor?: string;
  plateNumber?: string;
};
type ReceivedReview = { reviewer?: { name?: string }; targetRole?: "driver" | "passenger"; rating?: number; comment?: string; submittedAt?: string; ride?: { pickup?: string; destination?: string } };

export default function UserProfileScreen() {
  const router = useRouter();
  const { userId, rideId } = useLocalSearchParams<{ userId?: string; rideId?: string }>();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [vehicle, setVehicle] = useState<DriverApplication | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [reviews, setReviews] = useState<ReceivedReview[]>([]);
  const [completedRides, setCompletedRides] = useState(0);
  const [reliabilityPercent, setReliabilityPercent] = useState(100);

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      try {
        if (!userId) throw new Error("This profile is unavailable.");
        const token = await AsyncStorage.getItem("token");
        if (!token) throw new Error("Please log in again.");
        const readJson = async (response: Response) => {
          try { return await response.json(); } catch { return {}; }
        };
        const headers = { Authorization: `Bearer ${token}` };
        const response = await fetch(`${API_URL}/auth/users/${encodeURIComponent(userId)}`, { headers });
        const data = await readJson(response);
        if (response.status === 401) throw new Error("Your session expired. Log in again to view this profile.");

        let profile = data?.user as PublicUser | undefined;
        let driverApplication = data?.driverApplication as DriverApplication | null;
        if ((!response.ok || !profile || typeof profile._id !== "string") && rideId) {
          // Ride details is also a compatible fallback while the public profile API is being deployed.
          const rideResponse = await fetch(`${API_URL}/rides/${encodeURIComponent(rideId)}`, { headers });
          const rideData = await readJson(rideResponse);
          const rideDriver = rideData?.ride?.driverId as PublicUser | undefined;
          if (rideResponse.ok && rideDriver && String(rideDriver._id) === String(userId)) {
            profile = { ...rideDriver, isDriver: true };
            driverApplication = rideData.driverApplication || null;
          }
        }
        if (!profile || typeof profile._id !== "string") {
          throw new Error(data?.message || "This profile could not be found.");
        }
        if (active) {
          setUser(profile);
          setVehicle(driverApplication || null);
          setReviews(Array.isArray(data.reviews) ? data.reviews : []);
          setCompletedRides(Number(data.completedRides ?? profile.completed_rides ?? 0));
          setReliabilityPercent(Number(data.reliabilityPercent ?? 100));
          setAvatarFailed(false);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Unable to load this profile.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadProfile();
    return () => { active = false; };
  }, [userId]);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}><BackButton /><Text style={styles.title}>Student Profile</Text></View>
        {loading ? <ActivityIndicator style={styles.state} color="#F28A24" size="large" /> : error ? (
          <View style={styles.card}><Text style={styles.error}>{error}</Text>{/log in|session expired/i.test(error) && <TouchableOpacity style={styles.retryButton} onPress={() => router.replace("/login")}><Text style={styles.retryText}>Log in</Text></TouchableOpacity>}</View>
        ) : user ? (
          <>
            <View style={styles.hero}>
              {user.profilePicture && !avatarFailed ? <Image source={{ uri: user.profilePicture }} style={styles.avatar} onError={() => setAvatarFailed(true)} /> : <View style={styles.avatarFallback}><Text style={styles.avatarLetter}>{user.name?.slice(0, 1).toUpperCase() || "?"}</Text></View>}
              <Text style={styles.name}>{user.name || "Campus student"}</Text>
              <Text style={styles.role}>{vehicle ? "Approved driver" : user.isDriver ? "Registered driver" : "Campus student"}</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Profile information</Text>
              <Info label="Matric number" value={user.matricNumber} />
              <Info label="Gender" value={user.gender?.replace(/_/g, " ")} />
              <Info label="Campus member since" value={user.createdAt && !Number.isNaN(new Date(user.createdAt).getTime()) ? new Date(user.createdAt).toLocaleDateString() : undefined} />
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Ride statistics</Text>
              <Info label="Completed rides" value={String(completedRides)} />
              <Info label="Reliability" value={`${reliabilityPercent}%`} />
            </View>

            {vehicle && <View style={styles.card}>
              <Text style={styles.sectionTitle}>Vehicle information</Text>
              <Info label="Vehicle model" value={vehicle.vehicleModel} />
              <Info label="Vehicle colour" value={vehicle.vehicleColor} />
              <Info label="Plate number" value={vehicle.plateNumber} />
            </View>}

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Reviews received{reviews.length ? ` · ${(reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / reviews.length).toFixed(1)} ★` : ""}</Text>
              {reviews.length === 0 ? <Text style={styles.reviewEmpty}>No completed trip reviews yet.</Text> : reviews.slice(0, 5).map((review, index) => <View key={`${review.submittedAt}-${index}`} style={styles.reviewItem}><Text style={styles.reviewAuthor}>{review.reviewer?.name || "CampusRide user"} · {review.rating}/5 ★</Text><Text style={styles.reviewTrip}>{review.ride?.pickup || "Ride"} → {review.ride?.destination || ""}</Text>{review.comment ? <Text style={styles.reviewComment}>{review.comment}</Text> : null}</View>)}
            </View>

            <TouchableOpacity style={styles.messageButton} onPress={() => router.push({ pathname: "/messages", params: { userId: user._id, ...(rideId ? { rideId } : {}) } })}>
              <Text style={styles.messageText}>Message {((user.name || "").trim().split(/\s+/).filter(Boolean)[0] || "student")}</Text>
            </TouchableOpacity>
          </>
        ) : null}
      </ScrollView>
      <NavBar active="profile" />
    </View>
  );
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return <View style={styles.infoRow}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value || "Not provided"}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFF9F2" },
  content: { width: "100%", maxWidth: 680, alignSelf: "center", paddingHorizontal: 20, paddingTop: 48, paddingBottom: 110 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 18 },
  title: { fontSize: 21, fontWeight: "bold", color: "#292929" },
  state: { marginTop: 50 },
  hero: { alignItems: "center", backgroundColor: "#fff", borderRadius: 16, padding: 22, marginBottom: 14, borderWidth: 1, borderColor: "#eee5dc" },
  avatar: { width: 88, height: 88, borderRadius: 44, marginBottom: 12 },
  avatarFallback: { width: 88, height: 88, borderRadius: 44, marginBottom: 12, backgroundColor: "#fff0dd", alignItems: "center", justifyContent: "center" },
  avatarLetter: { fontSize: 32, fontWeight: "bold", color: "#a15b17" },
  name: { fontSize: 20, fontWeight: "bold", color: "#292929" },
  role: { marginTop: 5, color: "#8b6744", fontSize: 12 },
  card: { backgroundColor: "#fff", borderRadius: 14, padding: 16, marginBottom: 13, borderWidth: 1, borderColor: "#eee5dc" },
  sectionTitle: { fontSize: 15, fontWeight: "bold", color: "#292929", marginBottom: 8 },
  reviewEmpty: { color: "#81776D", fontSize: 12 },
  reviewItem: { borderTopWidth: 1, borderTopColor: "#F2EEE8", paddingVertical: 10, gap: 4 },
  reviewAuthor: { fontSize: 12, fontWeight: "700", color: "#39332D" },
  reviewTrip: { color: "#8A7F74", fontSize: 10 },
  reviewComment: { color: "#5B5148", fontSize: 12, lineHeight: 17 },
  infoRow: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#f2eee9" },
  infoLabel: { fontSize: 12, color: "#888" },
  infoValue: { flexShrink: 1, textAlign: "right", fontSize: 12, fontWeight: "600", color: "#39332d", textTransform: "capitalize" },
  messageButton: { backgroundColor: "#F28A24", borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 2 },
  messageText: { color: "#fff", fontWeight: "bold", fontSize: 14 },
  error: { color: "#B42318", textAlign: "center" },
  retryButton: { alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 18, marginTop: 10, backgroundColor: "#F28A24", borderRadius: 9 },
  retryText: { color: "#fff", fontWeight: "bold" },
});
