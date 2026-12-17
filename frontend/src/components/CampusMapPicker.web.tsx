import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { FocusTarget } from "./CampusLeafletView";
import { VIRTUAL_STOPS, VirtualStop } from "./campusMapStops";

export { VIRTUAL_STOPS } from "./campusMapStops";
export type { VirtualStop } from "./campusMapStops";

export type MapMode = "campus" | "long-distance";
export type MapStop = VirtualStop & { mode?: MapMode };

type Props = {
  visible: boolean;
  pickup?: string;
  destination?: string;
  initialMode?: MapMode;
  onClose: () => void;
  onConfirm: (pickup: MapStop, destination: MapStop, mode?: MapMode) => void;
};

type NominatimItem = { place_id: number | string; display_name: string; name?: string; lat: string; lon: string };
const CAMPUS_CENTER = { lat: 1.5581, lng: 103.6382 };

function formatNominatim(item: NominatimItem): MapStop | null {
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const parts = item.display_name.split(",").map((part) => part.trim()).filter(Boolean);
  const title = (item.name || "").trim() || parts[0] || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  const area = parts.slice(title === parts[0] ? 1 : 0, 3).join(", ") || "Malaysia";
  return { code: `NOM-${item.place_id}`, name: title, area, lat, lng, mode: "long-distance" };
}

export default function CampusMapPicker({ visible, pickup = "", destination = "", initialMode = "campus", onClose, onConfirm }: Props) {
  const [mode, setMode] = useState<MapMode>(initialMode);
  const [pickupStop, setPickupStop] = useState<MapStop | null>(null);
  const [destinationStop, setDestinationStop] = useState<MapStop | null>(null);
  const [active, setActive] = useState<"pickup" | "destination">("pickup");
  const [query, setQuery] = useState("");
  const [longQuery, setLongQuery] = useState("");
  const [longResults, setLongResults] = useState<MapStop[]>([]);
  const [longLoading, setLongLoading] = useState(false);
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);
  const [error, setError] = useState("");
  const [tileError, setTileError] = useState(false);
  const [LeafletView, setLeafletView] = useState<React.ComponentType<any> | null>(null);

  useEffect(() => {
    let mounted = true;
    import("./CampusLeafletView")
      .then((module) => {
        if (mounted) setLeafletView(() => module.default);
      })
      .catch(() => {
        if (mounted) setTileError(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const foundPickup = VIRTUAL_STOPS.find((stop) => stop.name.toLowerCase() === pickup.toLowerCase());
    const foundDest = VIRTUAL_STOPS.find((stop) => stop.name.toLowerCase() === destination.toLowerCase());
    setMode(initialMode);
    setPickupStop(foundPickup ? { ...foundPickup, mode: "campus" } : null);
    setDestinationStop(foundDest ? { ...foundDest, mode: "campus" } : null);
    setActive(pickup ? "destination" : "pickup");
    setError("");
    setTileError(false);
    setQuery("");
    setLongQuery("");
    setLongResults([]);
  }, [visible, pickup, destination, initialMode]);

  useEffect(() => {
    if (!visible || mode !== "long-distance") return;
    const trimmed = longQuery.trim();
    if (trimmed.length < 2) {
      setLongResults([]);
      setLongLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        setLongLoading(true);
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(trimmed)}&countrycodes=my&limit=5`,
          { headers: { Accept: "application/json" }, signal: controller.signal }
        );
        if (!response.ok) throw new Error("Location search failed");
        const items = (await response.json()) as NominatimItem[];
        setLongResults(items.map(formatNominatim).filter((item): item is MapStop => item !== null));
      } catch (err: any) {
        if (err?.name !== "AbortError") setError("Location search unavailable. Click the map to pin instead.");
      } finally {
        if (!controller.signal.aborted) setLongLoading(false);
      }
    }, 350);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [visible, mode, longQuery]);

  const mapStop = active === "pickup" ? pickupStop : destinationStop;
  const filtered = useMemo(() => VIRTUAL_STOPS.filter((stop) => `${stop.name} ${stop.area} ${stop.code}`.toLowerCase().includes(query.toLowerCase())), [query]);

  const select = (stop: MapStop) => {
    if (active === "pickup") setPickupStop(stop);
    else setDestinationStop(stop);
    setActive(active === "pickup" ? "destination" : "pickup");
    setError("");
  };

  const selectLongDistance = (stop: MapStop) => {
    select(stop);
    setLongQuery("");
    setLongResults([]);
    setFocusTarget({ lat: stop.lat, lng: stop.lng, zoom: 15, key: Date.now() });
  };

  const handleMapTap = (lat: number, lng: number) => {
    if (mode !== "long-distance") return;
    const coord = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    select({
      code: `PIN-${active}-${lat.toFixed(5)}-${lng.toFixed(5)}`,
      name: `Pinned (${coord})`,
      area: coord,
      lat,
      lng,
      mode: "long-distance",
    });
  };

  const switchMode = (nextMode: MapMode) => {
    setMode(nextMode);
    setError("");
    if (nextMode === "campus") setFocusTarget({ lat: CAMPUS_CENTER.lat, lng: CAMPUS_CENTER.lng, zoom: 15, key: Date.now() });
  };

  const distance =
    pickupStop && destinationStop
      ? Math.round(
          Math.hypot(
            (pickupStop.lat - destinationStop.lat) * 111320,
            (pickupStop.lng - destinationStop.lng) * 111320 * Math.cos(((pickupStop.lat + destinationStop.lat) / 2) * (Math.PI / 180))
          )
        )
      : 0;
  const onTileError = () => setTileError(true);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={s.screen}>
        <View style={s.header}>
          <Pressable style={s.close} onPress={onClose}><Text style={s.closeText}>‹</Text></Pressable>
          <View>
            <Text style={s.title}>{mode === "campus" ? "Choose your stops" : "Long distance trip"}</Text>
            <Text style={s.subtitle}>{mode === "campus" ? "UTM Skudai · Campus Stops" : "Malaysia · Search or click map to pin"}</Text>
          </View>
        </View>
        <View style={s.map}>
          {LeafletView ? (
            <LeafletView
              mode={mode}
              stops={VIRTUAL_STOPS}
              pickup={pickupStop}
              destination={destinationStop}
              activeStop={mapStop}
              focusTarget={focusTarget}
              onSelect={select}
              onMapTap={handleMapTap}
              onLocateError={() => setError("Location unavailable. Check browser location permission.")}
              onTileError={onTileError}
            />
          ) : (
            <Text style={s.loading}>Loading map…</Text>
          )}
          {tileError && (
            <View pointerEvents="none" style={s.tileNote}>
              <Text style={s.tileNoteText}>Map tiles are unavailable. Check your connection.</Text>
            </View>
          )}
        </View>
        <View style={s.sheet}>
          <View style={s.modeRow}>
            <Pressable style={[s.modeTab, mode === "campus" && s.modeTabActive]} onPress={() => switchMode("campus")}>
              <Text style={[s.modeTabText, mode === "campus" && s.modeTabTextActive]}>Campus</Text>
            </Pressable>
            <Pressable style={[s.modeTab, mode === "long-distance" && s.modeTabActive]} onPress={() => switchMode("long-distance")}>
              <Text style={[s.modeTabText, mode === "long-distance" && s.modeTabTextActive]}>Long Distance</Text>
            </Pressable>
          </View>
          <View style={s.fields}>
            <Pressable style={[s.field, active === "pickup" && s.pickupActive]} onPress={() => setActive("pickup")}>
              <Text style={s.fieldLabel}>PICKUP</Text>
              <Text numberOfLines={1} style={s.fieldValue}>{pickupStop?.name || "Choose pickup"}</Text>
            </Pressable>
            <Pressable style={s.swap} onPress={() => { setPickupStop(destinationStop); setDestinationStop(pickupStop); setError(""); }}>
              <Text style={s.swapText}>⇄</Text>
            </Pressable>
            <Pressable style={[s.field, active === "destination" && s.dropActive]} onPress={() => setActive("destination")}>
              <Text style={s.fieldLabel}>DROP-OFF</Text>
              <Text numberOfLines={1} style={s.fieldValue}>{destinationStop?.name || "Choose drop-off"}</Text>
            </Pressable>
          </View>
          {mode === "campus" ? (
            <>
              <TextInput value={query} onChangeText={setQuery} placeholder="Search campus stops" style={s.search} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.stops}>
                {filtered.map((stop) => (
                  <Pressable key={stop.code} style={[s.stop, mapStop?.code === stop.code && s.stopOn]} onPress={() => select({ ...stop, mode: "campus" })}>
                    <Text style={s.stopName}>{stop.name}</Text>
                    <Text style={s.stopArea}>{stop.area}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : (
            <View>
              <View style={s.searchWrap}>
                <TextInput
                  value={longQuery}
                  onChangeText={setLongQuery}
                  placeholder={`Search ${active === "pickup" ? "pickup" : "drop-off"} location in Malaysia`}
                  style={[s.search, s.searchInline]}
                />
                {longLoading && <ActivityIndicator size="small" color="#f28a24" style={s.loader} />}
              </View>
              {longResults.length > 0 ? (
                <ScrollView style={s.results} keyboardShouldPersistTaps="handled">
                  {longResults.map((item) => (
                    <Pressable key={item.code} style={s.resultItem} onPress={() => selectLongDistance(item)}>
                      <Text numberOfLines={1} style={s.resultTitle}>{item.name}</Text>
                      <Text numberOfLines={1} style={s.resultArea}>{item.area}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : (
                <Text style={s.tapHint}>Search above or tap anywhere on the map to drop a {active} pin.</Text>
              )}
            </View>
          )}
          <Text style={s.route} numberOfLines={2}>
            {pickupStop?.name || "Pickup"} → {destinationStop?.name || "Drop-off"}
            {distance ? ` · ${(distance / 1000).toFixed(1)} km approx.` : ""}
          </Text>
          {!!error && <Text style={s.error}>{error}</Text>}
          <Pressable
            disabled={!pickupStop || !destinationStop}
            style={[s.confirm, (!pickupStop || !destinationStop) && s.disabled]}
            onPress={() => {
              if (!pickupStop || !destinationStop) return;
              const sameLocation =
                pickupStop.code === destinationStop.code ||
                (Math.abs(pickupStop.lat - destinationStop.lat) < 0.00005 && Math.abs(pickupStop.lng - destinationStop.lng) < 0.00005);
              if (sameLocation) {
                setError("Choose two different locations.");
                return;
              }
              onConfirm(pickupStop, destinationStop, mode);
              onClose();
            }}
          >
            <Text style={s.confirmText}>{mode === "campus" ? "Confirm Stops" : "Confirm Locations"}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, minHeight: 0, backgroundColor: "#f8f6f2" },
  header: { height: 66, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, backgroundColor: "white" },
  close: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#fff2e3", alignItems: "center", justifyContent: "center" },
  closeText: { fontSize: 30, color: "#a15b17", lineHeight: 34 },
  title: { fontSize: 17, fontWeight: "800", color: "#292929" },
  subtitle: { fontSize: 11, color: "#82796f", marginTop: 2 },
  map: { flex: 1, minHeight: 180, position: "relative" },
  loading: { textAlign: "center", marginTop: 40, color: "#756b61" },
  tileNote: { position: "absolute", left: 12, bottom: 12, padding: 9, backgroundColor: "#fff", borderRadius: 9 },
  tileNoteText: { fontSize: 11, color: "#6b5240" },
  sheet: { backgroundColor: "white", padding: 14, paddingBottom: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  modeRow: { flexDirection: "row", backgroundColor: "#f5efe7", borderRadius: 12, padding: 3, marginBottom: 10, gap: 4 },
  modeTab: { flex: 1, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  modeTabActive: { backgroundColor: "#f28a24" },
  modeTabText: { fontSize: 12, fontWeight: "700", color: "#756b61" },
  modeTabTextActive: { color: "white" },
  fields: { flexDirection: "row", alignItems: "center", gap: 7 },
  field: { flex: 1, minWidth: 0, minHeight: 54, padding: 8, borderRadius: 10, borderWidth: 1, borderColor: "#e9e2d9", justifyContent: "center" },
  pickupActive: { borderColor: "#16834b" },
  dropActive: { borderColor: "#2874c8" },
  fieldLabel: { fontSize: 9, color: "#8a8178", fontWeight: "800", letterSpacing: 1 },
  fieldValue: { fontSize: 12, color: "#322d28", fontWeight: "600", marginTop: 4 },
  swap: { width: 35, height: 40, alignItems: "center", justifyContent: "center" },
  swapText: { fontSize: 22, color: "#a15b17" },
  search: { height: 42, borderRadius: 10, borderWidth: 1, borderColor: "#eee7df", marginTop: 9, paddingHorizontal: 12, fontSize: 13 },
  searchWrap: { flexDirection: "row", alignItems: "center", borderRadius: 10, borderWidth: 1, borderColor: "#eee7df", marginTop: 9, paddingRight: 10 },
  searchInline: { flex: 1, borderWidth: 0, marginTop: 0 },
  loader: { marginLeft: 6 },
  results: { maxHeight: 132, marginTop: 6, borderRadius: 10, borderWidth: 1, borderColor: "#eee7df", backgroundColor: "#faf8f5" },
  resultItem: { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#eee7df" },
  resultTitle: { fontSize: 12, fontWeight: "700", color: "#322d28" },
  resultArea: { fontSize: 10, color: "#877e75", marginTop: 2 },
  tapHint: { fontSize: 11, color: "#82796f", marginTop: 8 },
  stops: { maxHeight: 68, marginTop: 8 },
  stop: { paddingHorizontal: 10, paddingVertical: 8, marginRight: 7, borderRadius: 10, backgroundColor: "#faf8f5", borderWidth: 1, borderColor: "#eee7df", maxWidth: 175 },
  stopOn: { borderColor: "#f28a24", backgroundColor: "#fff6ec" },
  stopName: { fontSize: 11, fontWeight: "700", color: "#433a31" },
  stopArea: { fontSize: 9, color: "#877e75", marginTop: 2 },
  route: { fontSize: 12, fontWeight: "700", color: "#4c4238", marginTop: 10 },
  error: { color: "#b42318", fontSize: 11, marginTop: 5 },
  confirm: { height: 48, borderRadius: 12, backgroundColor: "#f28a24", alignItems: "center", justifyContent: "center", marginTop: 10 },
  disabled: { backgroundColor: "#d5d0ca" },
  confirmText: { color: "white", fontSize: 14, fontWeight: "800" },
});
