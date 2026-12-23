
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NavBar from "../components/NavBar";
import BackButton from "../components/BackButton";
import LogoutButton from "../components/LogoutButton";
import { API_URL } from "../constants/api";

type User = {
  _id?: string;
  id?: string;
  name: string;
  matricNumber?: string;
  matricNo?: string;
  profilePicture?: string | null;
  completed_rides?: number;
};

type ReceivedReview = { reviewer?: { name?: string }; targetRole?: "driver" | "passenger"; rating?: number; comment?: string; submittedAt?: string; ride?: { pickup?: string; destination?: string } };

export default function Profile() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [reviews, setReviews] = useState<ReceivedReview[]>([]);
  const [completedRides, setCompletedRides] = useState(0);
  const [reliabilityPercent, setReliabilityPercent] = useState(100);
  const [reviewsLoading, setReviewsLoading] = useState(true);

  useFocusEffect(
    React.useCallback(() => {
      const loadUser = async () => {
        try {
          const savedUser = await AsyncStorage.getItem("user");
          const savedImage = await AsyncStorage.getItem("profileImage");

          if (savedUser) {
            const userData = JSON.parse(savedUser);

            setUser({
              ...userData,
              matricNumber:
                userData.matricNumber || userData.matricNo || "",
              profilePicture:
                userData.profilePicture || savedImage || null,
            });
          }
          const token = await AsyncStorage.getItem("token");
          if (token) {
            const response = await fetch(`${API_URL}/auth/profile`, { headers: { Authorization: `Bearer ${token}` } });
            const data = await response.json();
            if (response.ok) {
              setUser(data.user || null);
              setReviews(Array.isArray(data.reviews) ? data.reviews : []);
              setCompletedRides(Number(data.completedRides ?? data.user?.completed_rides ?? 0));
              setReliabilityPercent(Number(data.reliabilityPercent ?? 100));
            }
          }
        } catch (error) {
          console.log("Unable to retrieve user:", error);
        } finally {
          setReviewsLoading(false);
        }
      };

      loadUser();
    }, [])
  );

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <BackButton />
          <Text style={styles.headerTitle}>My Profile</Text>
          <View style={{ width: 40 }} />
        </View>

        {/* Profile Information */}
        <View style={styles.profileCard}>
          <View style={styles.profileInfo}>
            <View style={styles.avatar}>
              {user?.profilePicture ? (
                <Image
                  source={{ uri: user.profilePicture }}
                  style={styles.profileImage}
                />
              ) : (
                <Text style={styles.avatarText}>👤</Text>
              )}
            </View>

            <View style={styles.userDetails}>
              <Text style={styles.name}>
                {user?.name || "Student"}
              </Text>

              <View style={styles.verified}>
                <Text style={styles.verifiedText}>
                  ✓ Verified Student
                </Text>
              </View>

              <Text style={styles.matric}>
                {user?.matricNumber || user?.matricNo || ""}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.editButton}
            onPress={() => router.push("/manage-profile")}
          >
            <Text style={styles.editText}>✎  Manage Profile</Text>
          </TouchableOpacity>
        </View>

        {/* RYDE Statistics */}
        <View style={styles.statsCard}>
          <Text style={styles.sectionTitle}>
            📊  My Ride Statistics
          </Text>

          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statIcon}>🚘</Text>
              <Text style={styles.statNumber}>{completedRides}</Text>
              <Text style={styles.statLabel}>Rides</Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statItem}>
              <Text style={styles.statIcon}>⭐</Text>
              <Text style={styles.statNumber}>{reviews.length ? (reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / reviews.length).toFixed(1) : "—"}</Text>
              <Text style={styles.statLabel}>Rating</Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statItem}>
              <Text style={styles.statIcon}>🌿</Text>
              <Text style={styles.statNumber}>{reliabilityPercent}%</Text>
              <Text style={styles.statLabel}>Reliability</Text>
            </View>
          </View>
        </View>

        {/* My Reviews */}
        <View style={styles.reviewsCard}>
          <Text style={styles.reviewsTitle}>⭐  Reviews received</Text>
          {reviewsLoading ? <ActivityIndicator color="#F28A24" /> : reviews.length === 0 ? <Text style={styles.reviewEmpty}>Completed ride reviews will appear here.</Text> : reviews.slice(0, 5).map((review, index) => <View key={`${review.submittedAt}-${index}`} style={styles.reviewItem}><View style={styles.reviewTop}><Text style={styles.reviewAuthor}>{review.reviewer?.name || "CampusRide user"}</Text><Text style={styles.reviewRating}>{"★".repeat(Math.max(0, Math.min(5, Number(review.rating || 0))))} {review.rating}/5</Text></View><Text style={styles.reviewTrip}>{review.ride?.pickup || "Ride"} → {review.ride?.destination || ""}</Text>{review.comment ? <Text style={styles.reviewComment}>{review.comment}</Text> : null}</View>)}
        </View>

        <TouchableOpacity
          style={styles.driverButton}
          onPress={() => router.push("/driver-application")}
        >
            <Text style={styles.driverButtonText}>🚗  Apply as Driver</Text>
        </TouchableOpacity>

        <LogoutButton />

      </ScrollView>
      
      <NavBar active="profile" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#FFE7D6",
  },

  content: {
    paddingHorizontal: 20,
    paddingBottom: 105,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 15,
    marginTop: 40,
    marginBottom: 20,
  },

  headerTitle: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#000000",
  },

  profileCard: {
    backgroundColor: "#FFD9BD",
    borderRadius: 20,
    padding: 18,
    marginBottom: 20,
  },

  profileInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 15,
  },

  avatar: {
    width: 90,
    height: 90,
    borderRadius: 50,
    backgroundColor: "#FF781F",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },

  avatarText: {
    fontSize: 42,
  },

  profileImage: {
    width: "100%",
    height: "100%",
    borderRadius: 50,
  },

  userDetails: {
    flex: 1,
  },

  name: {
    fontSize: 19,
    fontWeight: "bold",
    color: "#222",
  },

  verified: {
    backgroundColor: "#D7F5DE",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 15,
    alignSelf: "flex-start",
    marginTop: 6,
  },

  verifiedText: {
    color: "#168B43",
    fontSize: 11,
    fontWeight: "bold",
  },

  matric: {
    fontSize: 13,
    color: "#555",
    marginTop: 6,
  },

  editButton: {
    backgroundColor: "#FF781F",
    padding: 13,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 18,
  },

  editText: {
    color: "#FFF",
    fontSize: 15,
    fontWeight: "bold",
  },

  statsCard: {
    backgroundColor: "#FFF",
    borderRadius: 20,
    padding: 18,
    marginBottom: 20,
  },

  sectionTitle: {
    fontSize: 17,
    fontWeight: "bold",
    color: "#222",
    marginBottom: 20,
  },

  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },

  statItem: {
    flex: 1,
    alignItems: "center",
  },

  statIcon: {
    fontSize: 27,
    marginBottom: 7,
  },

  statNumber: {
    fontSize: 25,
    fontWeight: "bold",
    color: "#222",
  },

  statLabel: {
    fontSize: 12,
    color: "#777",
    marginTop: 3,
  },

  statDivider: {
    width: 1,
    height: 65,
    backgroundColor: "#DDD",
  },

  menuCard: {
    backgroundColor: "#FFF",
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  reviewsCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#F1E7DB", borderRadius: 16, padding: 16, marginBottom: 12 },
  reviewsTitle: { fontSize: 15, fontWeight: "bold", color: "#292929", marginBottom: 10 },
  reviewEmpty: { color: "#81776D", fontSize: 12 },
  reviewItem: { borderTopWidth: 1, borderTopColor: "#F2EEE8", paddingVertical: 10, gap: 4 },
  reviewTop: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  reviewAuthor: { flex: 1, fontSize: 12, fontWeight: "700", color: "#39332D" },
  reviewRating: { color: "#A15B17", fontWeight: "700", fontSize: 11 },
  reviewTrip: { color: "#8A7F74", fontSize: 10 },
  reviewComment: { color: "#5B5148", fontSize: 12, lineHeight: 17 },

  menuIcon: {
    fontSize: 28,
    width: 48,
  },

  menuDetails: {
    flex: 1,
  },

  menuTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#222",
  },

  menuDescription: {
    fontSize: 12,
    color: "#777",
    marginTop: 5,
  },

  arrow: {
    fontSize: 28,
    color: "#555",
    marginLeft: 8,
  },

  logoutButton: {
    backgroundColor: "#FFD5CE",
    padding: 16,
    borderRadius: 16,
    alignItems: "center",
    marginTop: 8,
    marginBottom: 20,
  },

  logoutText: {
    color: "#D92525",
    fontSize: 16,
    fontWeight: "bold",
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 25,
  },

  modalContainer: {
    width: "100%",
    backgroundColor: "#FFE7D6",
    borderRadius: 22,
    padding: 25,
    alignItems: "center",
  },

  modalIcon: {
    width: 65,
    height: 65,
    borderRadius: 40,
    backgroundColor: "#FFD5CE",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 15,
  },

  modalIconText: {
    fontSize: 35,
    color: "#D92525",
    fontWeight: "bold",
  },

  modalTitle: {
    fontSize: 21,
    fontWeight: "bold",
    color: "#222",
  },

  modalMessage: {
    fontSize: 14,
    color: "#666",
    textAlign: "center",
    marginTop: 10,
    lineHeight: 21,
  },

  modalButtons: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
    marginTop: 25,
  },

  cancelButton: {
    flex: 1,
    padding: 13,
    borderRadius: 10,
    backgroundColor: "#FFF",
    alignItems: "center",
  },

  cancelText: {
    color: "#333",
    fontWeight: "bold",
  },

  confirmButton: {
    flex: 1,
    padding: 13,
    borderRadius: 10,
    backgroundColor: "#FF781F",
    alignItems: "center",
  },

  confirmText: {
    color: "#FFF",
    fontWeight: "bold",
  },

  driverButton: {
  backgroundColor: "#FF781F",
  borderWidth: 1.5,
  borderColor: "#FF781F",
  padding: 13,
  borderRadius: 12,
  alignItems: "center",
  marginTop: 10,
},

driverButtonText: {
  color: "#FFFFFF",
  fontSize: 15,
  fontWeight: "bold",
},

});
