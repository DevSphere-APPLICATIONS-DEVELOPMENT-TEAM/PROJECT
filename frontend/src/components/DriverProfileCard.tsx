import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

interface DriverProfileCardProps {
  rideId: string;
  driver: {
    _id?: string;
    name: string;
    profilePicture?: string | null;
  } | null;
}

export default function DriverProfileCard({ rideId, driver }: DriverProfileCardProps) {
  const router = useRouter();

  if (!driver) return <Text style={styles.unavailable}>Driver information unavailable</Text>;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View ${driver.name || "driver"} profile`}
      style={styles.profileButton}
      onPress={() => {
        if (!driver._id) return;
        router.push({ pathname: "/user-profile", params: { userId: driver._id, rideId } });
      }}
    >
      {driver.profilePicture ? <Image source={{ uri: driver.profilePicture }} style={styles.avatar} /> : <View style={styles.placeholder}><Text style={styles.placeholderText}>{driver.name?.slice(0, 1).toUpperCase() || "?"}</Text></View>}
      <View style={styles.nameBlock}>
        <Text style={styles.name}>{driver.name || "Campus Ride Driver"}</Text>
        <Text style={styles.viewProfile}>View profile ›</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  profileButton: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 3 },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  placeholder: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#FFF0DD", alignItems: "center", justifyContent: "center" },
  placeholderText: { fontSize: 18, fontWeight: "bold", color: "#A15B17" },
  nameBlock: { gap: 3 },
  name: { fontSize: 13, fontWeight: "bold", color: "#333" },
  viewProfile: { fontSize: 10, color: "#A15B17" },
  unavailable: { flex: 1, fontSize: 12, color: "#999" },
});
