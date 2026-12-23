import { useEffect, useState } from "react";
import { API_URL } from "../constants/api";

export type RoutePoint = { name: string; latitude: number; longitude: number };
export type ActiveTripRouteProps = {
  pickup: string;
  destination: string;
  liveLocation?: { latitude: number; longitude: number } | null;
};

export function useTripRoutePoints(pickup: string, destination: string) {
  const [points, setPoints] = useState<{ pickup: RoutePoint; destination: RoutePoint } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const lookup = async (query: string): Promise<RoutePoint> => {
      const response = await fetch(`${API_URL}/locations/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.locations) || !data.locations[0]) throw new Error("Could not locate both trip stops on the map.");
      const result = data.locations[0];
      return { name: result.name || query, latitude: Number(result.latitude), longitude: Number(result.longitude) };
    };
    setPoints(null);
    setError("");
    Promise.all([lookup(pickup), lookup(destination)]).then(([from, to]) => {
      if ([from.latitude, from.longitude, to.latitude, to.longitude].every(Number.isFinite)) setPoints({ pickup: from, destination: to });
      else setError("Map coordinates are unavailable for these stops.");
    }).catch((reason) => {
      if (reason?.name !== "AbortError") setError(reason instanceof Error ? reason.message : "Map route is unavailable.");
    });
    return () => controller.abort();
  }, [pickup, destination]);
  return { points, error };
}
