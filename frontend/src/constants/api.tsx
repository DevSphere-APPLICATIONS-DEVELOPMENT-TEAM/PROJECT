const DEFAULT_API_URL = "https://campusride-api-uny3.onrender.com/api";

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL?.trim() || DEFAULT_API_URL;

export const SOCKET_URL = API_URL.replace(/\/api\/?$/i, "");
