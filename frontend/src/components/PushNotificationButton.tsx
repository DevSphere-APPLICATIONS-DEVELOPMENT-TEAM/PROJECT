import React, { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { enablePushNotifications, pushSupported } from "../utils/pushNotifications";

export default function PushNotificationButton() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  if (!pushSupported()) return null;

  const enable = async () => {
    try {
      setBusy(true);
      setMessage("");
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again.");
      await enablePushNotifications(token);
      setMessage("Booking alerts are on.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to enable booking alerts.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <TouchableOpacity style={styles.button} onPress={enable} disabled={busy}>
        <Text style={styles.buttonText}>{busy ? "Enabling…" : "Enable booking alerts"}</Text>
      </TouchableOpacity>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 10, alignItems: "flex-start", gap: 6 },
  button: { backgroundColor: "#F28A24", borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14 },
  buttonText: { color: "#FFFFFF", fontWeight: "700" },
  message: { color: "#6B5E53" },
});
