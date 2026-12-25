import { Platform } from "react-native";
import { API_URL } from "../constants/api";

export const pushSupported = () =>
  Platform.OS === "web" && typeof window !== "undefined" &&
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const toKeyBytes = (base64Url: string) => {
  const base64 = (base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(window.atob(base64), (char) => char.charCodeAt(0));
};

export async function enablePushNotifications(token: string) {
  // Ask first: some browsers only allow this directly after a tap.
  if ((await Notification.requestPermission()) !== "granted") {
    throw new Error("Notifications are blocked. Allow them in your browser settings.");
  }
  const headers = { Authorization: `Bearer ${token}` };
  const keyResponse = await fetch(`${API_URL}/push/public-key`, { headers });
  const keyData = await keyResponse.json();
  if (!keyResponse.ok) throw new Error(keyData.message || "Unable to enable booking alerts.");

  await navigator.serviceWorker.register("/sw.js");
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ||
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKeyBytes(keyData.publicKey) }));

  const response = await fetch(`${API_URL}/push/subscribe`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  if (!response.ok) throw new Error("Unable to enable booking alerts.");
}

// Called on logout so the next person on this browser does not get these alerts.
export async function disablePushNotifications() {
  if (!pushSupported()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  await subscription?.unsubscribe();
}
