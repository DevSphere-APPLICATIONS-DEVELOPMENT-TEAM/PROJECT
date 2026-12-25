import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { API_URL } from "../constants/api";

type ReportedUser = {
  user: { _id: string; name: string; email?: string; matricNumber?: string; isSuspended?: boolean };
  reports: { _id: string; message: string; reporterName: string; trip: string }[];
};

async function request(path: string, options: RequestInit = {}) {
  const token = await AsyncStorage.getItem("token");
  const response = await fetch(`${API_URL}/admin${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Something went wrong.");
  return data;
}

export default function ReportedUsers() {
  const [items, setItems] = useState<ReportedUser[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await request("/reported-users");
      setItems(data.reportedUsers || []);
    } catch (error: any) {
      setNotice(error.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setSuspended = async (userId: string, suspended: boolean) => {
    try {
      setBusy(userId);
      const data = await request(`/users/${userId}/suspension`, { method: "PUT", body: JSON.stringify({ suspended }) });
      setNotice(data.message);
      await load();
    } catch (error: any) {
      setNotice(error.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View>
      <Text style={styles.title}>Reported Users ({items.length})</Text>
      <TouchableOpacity onPress={load}><Text style={styles.refresh}>Refresh reports</Text></TouchableOpacity>
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {items.length === 0 ? <Text style={styles.detail}>No reported users.</Text> : items.map(({ user, reports }) => (
        <View key={user._id} style={styles.card}>
          <Text style={styles.name}>{user.name}{user.isSuspended ? " (Suspended)" : ""}</Text>
          <Text style={styles.detail}>{user.matricNumber} · {user.email}</Text>
          {reports.map((report) => (
            <Text key={report._id} style={styles.report}>{report.reporterName}: {report.message} ({report.trip})</Text>
          ))}
          <TouchableOpacity
            style={[styles.button, user.isSuspended && styles.restore]}
            disabled={busy === user._id}
            onPress={() => setSuspended(user._id, !user.isSuspended)}
          >
            <Text style={styles.buttonText}>{busy === user._id ? "Processing..." : user.isSuspended ? "Restore Account" : "Suspend Account"}</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 19, fontWeight: "bold", color: "#292524", marginTop: 25, marginBottom: 8 },
  refresh: { color: "#B45309", fontWeight: "bold", marginBottom: 12 },
  notice: { color: "#292524", marginBottom: 10 },
  card: { backgroundColor: "#FFFFFF", padding: 18, borderRadius: 14, marginBottom: 18, borderWidth: 1, borderColor: "#F3E5C8" },
  name: { fontSize: 17, fontWeight: "bold", color: "#292524" },
  detail: { fontSize: 14, color: "#57534E", marginTop: 5, marginBottom: 5 },
  report: { fontSize: 13, color: "#57534E", marginTop: 8 },
  button: { backgroundColor: "#DC2626", padding: 13, borderRadius: 9, alignItems: "center", marginTop: 15 },
  restore: { backgroundColor: "#16A34A" },
  buttonText: { color: "#FFFFFF", fontWeight: "bold" },
});
