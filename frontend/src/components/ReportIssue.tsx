import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { API_URL } from "../constants/api";

export default function ReportIssue({ rideId }: { rideId: string }) {
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    try {
      setSending(true);
      setStatus("");
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/rides/${rideId}/safety-report`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to send your report.");
      setMessage("");
      setStatus("Report sent to the administrator.");
    } catch (error: any) {
      setStatus(error.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.box}>
      <Text style={styles.label}>Report a safety issue</Text>
      <TextInput style={styles.input} value={message} onChangeText={setMessage} placeholder="What happened?" multiline maxLength={1000} />
      <TouchableOpacity style={styles.button} onPress={send} disabled={sending || message.trim().length < 5}>
        <Text style={styles.buttonText}>{sending ? "Sending..." : "Send Report"}</Text>
      </TouchableOpacity>
      {status ? <Text style={styles.status}>{status}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 14, gap: 8 },
  label: { fontSize: 13, fontWeight: "700", color: "#991B1B" },
  input: { minHeight: 60, borderWidth: 1, borderColor: "#DFD3C5", borderRadius: 10, padding: 10, textAlignVertical: "top" },
  button: { minHeight: 40, borderRadius: 10, backgroundColor: "#B91C1C", alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  status: { fontSize: 12, color: "#4B4239" },
});
