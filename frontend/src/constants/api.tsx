const isLocalWeb =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

const DEFAULT_API_URL = isLocalWeb
  ? "http://localhost:5000/api"
  : "https://campusride-api-uny3.onrender.com/api";

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL?.trim() || DEFAULT_API_URL;

export const SOCKET_URL = API_URL.replace(/\/api\/?$/i, "");
