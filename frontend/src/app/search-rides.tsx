import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Keyboard,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import CampusMapPicker, { VIRTUAL_STOPS } from "../components/CampusMapPicker";
import LocationSearch, {
  LocationResult,
} from "../components/LocationSearch";
import RideCard from "../components/RideCard";
import {
  ApprovedRide,
  RideRouteFilter,
  getApprovedRides,
} from "../services/api";

const matchesFilters = (
  ride: ApprovedRide,
  filter: RideRouteFilter,
  femaleOnly: boolean
) => {
  const originTerm = (filter.pickup || "").trim().toLowerCase();
  const destTerm = (filter.destination || "").trim().toLowerCase();

  const matchesOrigin =
    !originTerm || ride.pickup.toLowerCase().includes(originTerm);
  const matchesDestination =
    !destTerm || ride.destination.toLowerCase().includes(destTerm);

  return matchesOrigin && matchesDestination &&
    (!femaleOnly || ride.femalePassengersOnly === true);
};

const resolveLocationText = (location: LocationResult) =>
  location.name && location.name !== "Unknown location"
    ? location.name
    : location.address;

const routeFilterValue = (value: string) => {
  const normalized = value.trim().toLowerCase();
  return VIRTUAL_STOPS.find((stop) => stop.name.toLowerCase() === normalized || stop.code.toLowerCase() === normalized)?.name || value.trim();
};

const routeFilterLabel = (value: string) =>
  VIRTUAL_STOPS.find((stop) => stop.code.toLowerCase() === value.trim().toLowerCase())?.name || value;

export default function SearchRidesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    pickup?: string;
    destination?: string;
    femaleOnly?: string;
  }>();

  const [pickup, setPickup] = useState("");
  const [destination, setDestination] = useState("");
  const [showMap, setShowMap] = useState(false);
  const [femaleOnly, setFemaleOnly] = useState(false);

  const [rides, setRides] = useState<ApprovedRide[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const [appliedFilter, setAppliedFilter] = useState<RideRouteFilter>({
    pickup: "",
    destination: "",
  });
  const [appliedFemaleOnly, setAppliedFemaleOnly] = useState(false);

  useEffect(() => {
    if (typeof params.pickup === "string") setPickup(params.pickup);
    if (typeof params.destination === "string") setDestination(params.destination);
  }, [params.pickup, params.destination]);

  // Guards against stale responses when the user clears or submits a newer query.
  const requestIdRef = useRef(0);
  const autoSearchKeyRef = useRef("");

  const handleBackToDashboard = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/dashboard");
    }
  };

  const fetchMatchingRides = useCallback(async (
    filter: RideRouteFilter,
    femaleOnlyFilter = appliedFemaleOnly
  ) => {
    const currentRequestId = ++requestIdRef.current;

    try {
      setLoading(true);
      setError("");
      setHasSearched(true);

      const token = await AsyncStorage.getItem("token");

      if (!token) {
        if (currentRequestId === requestIdRef.current) {
          setRides([]);
          setError("Please log in again to search available rides.");
        }
        return;
      }

      const data = await getApprovedRides(token, filter);
      if (currentRequestId !== requestIdRef.current) {
        return;
      }

      const filteredRides = (data.rides || []).filter((ride) =>
        matchesFilters(ride, filter, femaleOnlyFilter)
      );
      setRides(filteredRides);
    } catch (err) {
      if (currentRequestId !== requestIdRef.current) {
        return;
      }
      console.error("Search rides error:", err);
      setRides([]);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to connect to the server."
      );
    } finally {
      if (currentRequestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [appliedFemaleOnly]);

  useEffect(() => {
    const routePickup = typeof params.pickup === "string" ? params.pickup : "";
    const routeDestination = typeof params.destination === "string" ? params.destination : "";
    const routeFemaleOnly = params.femaleOnly === "true";
    if (!routePickup && !routeDestination && !routeFemaleOnly) return;

    const searchKey = `${routePickup}\u0000${routeDestination}\u0000${routeFemaleOnly}`;
    if (autoSearchKeyRef.current === searchKey) return;
    autoSearchKeyRef.current = searchKey;

    setPickup(routePickup);
    setDestination(routeDestination);
    setFemaleOnly(routeFemaleOnly);

    const nextFilter = {
      pickup: routeFilterValue(routePickup),
      destination: routeFilterValue(routeDestination),
    };
    setAppliedFilter(nextFilter);
    setAppliedFemaleOnly(routeFemaleOnly);
    fetchMatchingRides(nextFilter, routeFemaleOnly);
  }, [fetchMatchingRides, params.pickup, params.destination, params.femaleOnly]);

  const handleSearch = () => {
    Keyboard.dismiss();
    const nextFilter: RideRouteFilter = {
      pickup: routeFilterValue(pickup),
      destination: routeFilterValue(destination),
    };
    setAppliedFilter(nextFilter);
    setAppliedFemaleOnly(femaleOnly);
    fetchMatchingRides(nextFilter, femaleOnly);
  };

  const handleReset = () => {
    Keyboard.dismiss();
    requestIdRef.current += 1;
    setPickup("");
    setDestination("");
    setFemaleOnly(false);
    setAppliedFemaleOnly(false);
    setShowMap(false);
    setAppliedFilter({ pickup: "", destination: "" });
    setRides([]);
    setError("");
    setLoading(false);
    setHasSearched(false);
  };

  const hasActiveFilter = Boolean(
    appliedFilter.pickup?.trim() || appliedFilter.destination?.trim() || appliedFemaleOnly
  );

  const activeRouteSummary = [
    appliedFilter.pickup?.trim() ? `From ${routeFilterLabel(appliedFilter.pickup.trim())}` : "",
    appliedFilter.destination?.trim()
      ? `To ${routeFilterLabel(appliedFilter.destination.trim())}`
      : "",
    appliedFemaleOnly ? "Female-only" : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleBackToDashboard}
          accessibilityRole="button"
          accessibilityLabel="Back to dashboard"
        >
          <Text style={styles.backButtonText}>{"< Back"}</Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Search Rides</Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        {/* Filter Form */}
        <View style={styles.searchCard}>
          <Text style={styles.searchTitle}>Where would you like to go?</Text>

          <LocationSearch
            label="Origin / Pickup Location"
            value={pickup}
            placeholder="Search or enter origin (e.g., KTF)"
            onChangeText={(text) => {
              setPickup(text);
            }}
            onSelect={(location) => {
              setPickup(resolveLocationText(location));
            }}
          />

          <LocationSearch
            label="Destination"
            value={destination}
            placeholder="Search or enter destination (e.g., N28)"
            onChangeText={(text) => {
              setDestination(text);
            }}
            onSelect={(location) => {
              setDestination(resolveLocationText(location));
            }}
          />

          <TouchableOpacity
            style={styles.preferenceRow}
            accessibilityRole="switch"
            accessibilityState={{ checked: femaleOnly }}
            accessibilityLabel="Show female-only rides"
            onPress={() => setFemaleOnly((current) => !current)}
          >
            <View style={styles.preferenceCopy}>
              <Text style={styles.preferenceTitle}>Female-only rides</Text>
              <Text style={styles.preferenceHint}>Only show rides reserved for female passengers</Text>
            </View>
            <View style={[styles.switch, femaleOnly && styles.switchOn]}>
              <View style={[styles.switchKnob, femaleOnly && styles.switchKnobOn]} />
            </View>
          </TouchableOpacity>

          <View style={styles.searchActionsRow}>
            <TouchableOpacity style={styles.findButton} onPress={handleSearch}>
              <Text style={styles.findButtonText}>Find a Ride</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.resetButton} onPress={handleReset}>
              <Text style={styles.resetButtonText}>Reset</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Campus Map Picker */}
        <TouchableOpacity
          style={styles.mapToggle}
          onPress={() => setShowMap(true)}
          accessibilityRole="button"
        >
          <Text style={styles.mapToggleIcon}>⌖</Text>
          <View style={styles.mapToggleCopy}><Text style={styles.mapToggleText}>Choose pickup & destination on map</Text><Text style={styles.mapToggleHint}>Select virtual stops and preview the route</Text></View>
        </TouchableOpacity>

        <CampusMapPicker
          visible={showMap}
          pickup={pickup}
          destination={destination}
          onClose={() => setShowMap(false)}
          onConfirm={(pickupStop, destinationStop) => {
            setPickup(pickupStop.name);
            setDestination(destinationStop.name);
            setHasSearched(false);
            setRides([]);
          }}
        />

        {/* Matching Rides Results */}
        {hasSearched && (
          <View style={styles.resultsSection}>
            <View style={styles.resultsHeader}>
              <Text style={styles.sectionTitle}>
                {loading || error
                  ? "Matching Rides"
                  : `Matching Rides (${rides.length})`}
              </Text>
              {hasActiveFilter && (
                <Text style={styles.activeFilterText}>
                  {activeRouteSummary}
                </Text>
              )}
            </View>

            {loading ? (
              <View style={styles.statusCard}>
                <ActivityIndicator size="large" color="#F28A24" />
                <Text style={styles.statusText}>
                  Searching for matching rides...
                </Text>
              </View>
            ) : error ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>⚠️</Text>
                <Text style={styles.emptyTitle}>Unable to Load Rides</Text>
                <Text style={styles.emptyDescription}>{error}</Text>

                <TouchableOpacity
                  style={styles.retryButton}
                  onPress={() => fetchMatchingRides(appliedFilter)}
                >
                  <Text style={styles.retryButtonText}>Try Again</Text>
                </TouchableOpacity>
              </View>
            ) : rides.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>🚘</Text>
                <Text style={styles.emptyTitle}>No matching rides found</Text>
                <Text style={styles.emptyDescription}>
                  {hasActiveFilter
                    ? `No approved rides match ${activeRouteSummary}. Try another route or clear the filter.`
                    : "No approved rides are currently available."}
                </Text>
                <TouchableOpacity
                  style={styles.retryButton}
                  onPress={handleReset}
                >
                  <Text style={styles.retryButtonText}>Clear / Reset</Text>
                </TouchableOpacity>
              </View>
            ) : (
              rides.map((ride) => <RideCard key={ride._id} ride={ride} />)
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFF9F2",
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 55,
    paddingBottom: 16,
  },

  backButton: {
    backgroundColor: "#FFF0DD",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#F28A24",
  },

  backButtonText: {
    color: "#F28A24",
    fontSize: 14,
    fontWeight: "bold",
  },

  headerTitle: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#252525",
    marginLeft: 14,
  },

  scrollContent: {
    paddingBottom: 35,
  },

  searchCard: {
    backgroundColor: "#FFF0DD",
    marginHorizontal: 20,
    padding: 18,
    borderRadius: 18,
    marginBottom: 16,
  },

  searchTitle: {
    fontSize: 17,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 15,
  },

  presetSection: {
    marginTop: 2,
    marginBottom: 12,
  },

  presetHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },

  presetLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#6B5E53",
  },

  targetToggleRow: {
    flexDirection: "row",
    gap: 6,
  },

  targetTogglePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E6C7A8",
  },

  targetTogglePillActive: {
    backgroundColor: "#F28A24",
    borderColor: "#F28A24",
  },

  targetToggleText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#6B5E53",
  },

  targetToggleTextActive: {
    color: "#FFFFFF",
  },

  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  presetChip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E6C7A8",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },

  presetChipActive: {
    backgroundColor: "#F28A24",
    borderColor: "#F28A24",
  },

  presetChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#5C4735",
  },

  presetChipTextActive: {
    color: "#FFFFFF",
  },

  searchActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 2,
  },

  preferenceRow: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#EDE1D5",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 3,
    marginBottom: 14,
  },
  preferenceCopy: { flex: 1, paddingRight: 10 },
  preferenceTitle: { color: "#333", fontSize: 12, fontWeight: "700" },
  preferenceHint: { color: "#888", fontSize: 10, marginTop: 3 },
  switch: {
    width: 42,
    height: 24,
    borderRadius: 13,
    padding: 3,
    justifyContent: "center",
    backgroundColor: "#D8D4D0",
  },
  switchOn: { backgroundColor: "#F28A24" },
  switchKnob: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#FFFFFF",
    alignSelf: "flex-start",
  },
  switchKnobOn: { alignSelf: "flex-end" },

  findButton: {
    flex: 1,
    backgroundColor: "#F28A24",
    padding: 14,
    borderRadius: 10,
    alignItems: "center",
  },

  findButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "bold",
  },

  resetButton: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#F28A24",
  },

  resetButtonText: {
    color: "#F28A24",
    fontSize: 14,
    fontWeight: "bold",
  },

  mapToggle: {
    marginHorizontal: 20,
    marginBottom: 15,
    minHeight: 58,
    padding: 12,
    borderRadius: 12,
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    backgroundColor: "#FFF8F0",
    borderWidth: 1,
    borderColor: "#F28A24",
  },

  mapToggleText: {
    color: "#8C4C12",
    fontWeight: "bold",
    fontSize: 13,
  },
  mapToggleIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    textAlign: "center",
    textAlignVertical: "center",
    overflow: "hidden",
    backgroundColor: "#FFE7CC",
    color: "#A15B17",
    fontSize: 24,
  },
  mapToggleCopy: { flex: 1, minWidth: 0 },
  mapToggleHint: { color: "#8A8177", fontSize: 10, marginTop: 3 },

  resultsSection: {
    marginTop: 8,
  },

  resultsHeader: {
    marginHorizontal: 22,
    marginBottom: 14,
  },

  sectionTitle: {
    fontSize: 19,
    fontWeight: "bold",
    color: "#292929",
  },

  activeFilterText: {
    fontSize: 12,
    color: "#B45E14",
    fontWeight: "600",
    marginTop: 2,
  },

  statusCard: {
    backgroundColor: "#FFFFFF",
    marginHorizontal: 20,
    padding: 25,
    borderRadius: 15,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#F1E7DB",
  },

  statusText: {
    fontSize: 12,
    color: "#999",
    marginTop: 10,
  },

  emptyCard: {
    backgroundColor: "#FFFFFF",
    marginHorizontal: 20,
    padding: 25,
    borderRadius: 15,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#F1E7DB",
    marginBottom: 20,
  },

  emptyIcon: {
    fontSize: 35,
    marginBottom: 10,
  },

  emptyTitle: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#333",
  },

  emptyDescription: {
    fontSize: 12,
    color: "#999",
    marginTop: 5,
    textAlign: "center",
    lineHeight: 18,
  },

  retryButton: {
    backgroundColor: "#F28A24",
    paddingHorizontal: 25,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 15,
  },

  retryButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "bold",
  },
});
