
import React, { useEffect, useRef } from "react";
import { Animated, Easing, Image, Platform, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";

export default function StartupScreen() {
  const router = useRouter();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: 1150, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== "web" }),
      Animated.timing(progress, { toValue: 0, duration: 0, useNativeDriver: Platform.OS !== "web" }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [progress]);

  useEffect(() => {
    let active = true;
    const timeout = setTimeout(async () => {
      try {
        const token = await AsyncStorage.getItem("token");
        if (active) router.replace(token ? "/dashboard" : "/login");
      } catch (error) {
        console.log("Startup error:", error);
        if (active) router.replace("/login");
      }
    }, 2200);
    return () => { active = false; clearTimeout(timeout); };
  }, [router]);

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      <View pointerEvents="none" style={styles.glow} />
      <View style={styles.brand}>
        <Image source={require("../../assets/images/logoicon.png")} style={styles.logoImage} resizeMode="cover" />
        <Text style={styles.logo}><Text style={styles.logoAccent}>Campus</Text><Text style={styles.logoRide}>Ride</Text></Text>
        <Text style={styles.tagline}>Your campus, shared.</Text>
      </View>
      <View style={styles.loading}>
        <Text style={styles.loadingLabel}>Getting your ride space ready</Text>
        <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel="Loading">
          <Animated.View style={[styles.trackFill, { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-38, 58] }) }] }]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFF8EF",
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  glow: { position: "absolute", width: 290, height: 290, top: "25%", alignSelf: "center", borderRadius: 145, backgroundColor: "#FFEAD2", opacity: 0.72 },
  brand: { alignItems: "center", zIndex: 1 },
  logo: {
    marginTop: 22,
    fontSize: 30,
    lineHeight: 35,
    fontWeight: "800",
    letterSpacing: -0.7,
  },
  logoAccent: { color: "#302820" },
  logoRide: { color: "#F58220" },
  logoImage: {
    width: 92,
    height: 92,
    borderRadius: 26,
  },
  tagline: { marginTop: 9, color: "#877B6E", fontSize: 14, letterSpacing: 0.1 },
  loading: { position: "absolute", bottom: 54, alignItems: "center", gap: 12 },
  loadingLabel: { color: "#8F8376", fontSize: 12 },
  track: { width: 92, height: 4, borderRadius: 99, backgroundColor: "#F1E4D6", overflow: "hidden" },
  trackFill: { width: 38, height: 4, borderRadius: 99, backgroundColor: "#F58220" },
});
