import React, { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { FocusTarget } from "./CampusLeafletView";
import { VIRTUAL_STOPS, VirtualStop } from "./campusMapStops";
import LocationSearch, { LocationResult } from "./LocationSearch";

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

const CAMPUS_CENTER = { lat: 1.5581, lng: 103.6382 };

export default function CampusMapPicker({ visible, pickup = "", destination = "", initialMode = "campus", onClose, onConfirm }: Props) {
  const [mode, setMode] = useState<MapMode>(initialMode);
  const [pickupStop, setPickupStop] = useState<MapStop | null>(null);
  const [destinationStop, setDestinationStop] = useState<MapStop | null>(null);
  const [active, setActive] = useState<"pickup" | "destination">("pickup");
  const [query, setQuery] = useState("");
  const [longPickupText, setLongPickupText] = useState("");
  const [longDestinationText, setLongDestinationText] = useState("");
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
    setLongPickupText(foundPickup?.name || "");
    setLongDestinationText(foundDest?.name || "");
  }, [visible, pickup, destination, initialMode]);

  const mapStop = active === "pickup" ? pickupStop : destinationStop;
  const filtered = useMemo(() => VIRTUAL_STOPS.filter((stop) => `${stop.name} ${stop.area} ${stop.code}`.toLowerCase().includes(query.toLowerCase())), [query]);

  const select = (stop: MapStop) => {
    if (active === "pickup") setPickupStop(stop);
    else setDestinationStop(stop);
    setActive(active === "pickup" ? "destination" : "pickup");
    setError("");
  };

  const toLongDistanceStop = (location: LocationResult): MapStop => ({
    code: `LOCATION-${location.latitude}-${location.longitude}`,
    name: location.name || location.address,
    area: location.address,
    lat: location.latitude,
    lng: location.longitude,
    mode: "long-distance",
  });

  const selectLongLocation = (which: "pickup" | "destination", location: LocationResult) => {
    const stop = toLongDistanceStop(location);
    if (which === "pickup") {
      setPickupStop(stop);
      setLongPickupText(stop.name);
      setActive("destination");
    } else {
      setDestinationStop(stop);
      setLongDestinationText(stop.name);
    }
    setError("");
  };

  const fillPopularPlace = (name: string) => {
    if (active === "pickup") {
      setLongPickupText(name);
      setPickupStop(null);
    } else {
      setLongDestinationText(name);
      setDestinationStop(null);
    }
    setError("");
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
            <Text style={s.subtitle}>{mode === "campus" ? "UTM Skudai · Campus Stops" : "Intercity pickup & drop-off"}</Text>
          </View>
        </View>
        <View style={s.modeRow}>
          <Pressable style={[s.modeTab, mode === "campus" && s.modeTabActive]} onPress={() => switchMode("campus")}>
            <Text style={[s.modeTabText, mode === "campus" && s.modeTabTextActive]}>Campus</Text>
          </Pressable>
          <Pressable style={[s.modeTab, mode === "long-distance" && s.modeTabActive]} onPress={() => switchMode("long-distance")}>
            <Text style={[s.modeTabText, mode === "long-distance" && s.modeTabTextActive]}>Long Distance</Text>
          </Pressable>
        </View>
        {mode === "campus" && <View style={s.map}>
          {LeafletView ? (
            <LeafletView
              mode={mode}
              stops={VIRTUAL_STOPS}
              pickup={pickupStop}
              destination={destinationStop}
              activeStop={mapStop}
              focusTarget={focusTarget}
              onSelect={select}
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
        </View>}
        <View style={[s.sheet, mode === "long-distance" && s.longSheet]}>
          {mode === "campus" ? <View style={s.fields}>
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
          </View> : <View style={s.longDistanceForm}>
            <View style={s.longLocationRow}>
              <View style={s.longLocationIcon}><Text style={s.longLocationDot}>●</Text></View>
              <View style={s.longLocationSearch}>
                <LocationSearch label="Pickup location" value={longPickupText} placeholder="e.g. Seremban Sentral" onChangeText={(text) => { setLongPickupText(text); setPickupStop(null); setActive("pickup"); }} onSelect={(location) => selectLongLocation("pickup", location)} />
              </View>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Swap pickup and drop-off" style={s.longSwap} onPress={() => { setPickupStop(destinationStop); setDestinationStop(pickupStop); setLongPickupText(longDestinationText); setLongDestinationText(longPickupText); setActive("pickup"); setError(""); }}><Text style={s.longSwapText}>⇅</Text></Pressable>
            <View style={s.longLocationRow}>
              <View style={s.longLocationIcon}><Text style={[s.longLocationDot, s.destinationDot]}>■</Text></View>
              <View style={s.longLocationSearch}>
                <LocationSearch label="Drop-off location" value={longDestinationText} placeholder="e.g. KL Sentral / TBS" onChangeText={(text) => { setLongDestinationText(text); setDestinationStop(null); setActive("destination"); }} onSelect={(location) => selectLongLocation("destination", location)} />
              </View>
            </View>
            <View style={s.popularHeader}><Text style={s.popularLabel}>POPULAR INTERCITY POINTS</Text><Text style={s.popularHint}>Tap to fill</Text></View>
            <View style={s.popularChips}>{["TBS", "KL Sentral", "KLIA", "Seremban 2", "Melaka Sentral"].map((place) => <Pressable key={place} style={s.popularChip} onPress={() => fillPopularPlace(place)}><Text style={s.popularChipText}>{place}</Text></Pressable>)}</View>
            <View style={s.longTip}><Text style={s.tipIcon}>⌖</Text><View style={s.tipCopy}><Text style={s.tipTitle}>Fast intercity search</Text><Text style={s.tipText}>Type any station, mall, or town — no map needed for long distance carpool.</Text></View></View>
          </View>}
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
          ) : null}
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
            <Text style={s.confirmText}>{mode === "campus" ? "Confirm Stops" : "Confirm Long Distance Trip"}</Text>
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
  modeRow: { flexDirection: "row", backgroundColor: "#f5efe7", borderRadius: 12, padding: 3, marginHorizontal: 14, marginTop: 12, marginBottom: 10, gap: 4 },
  modeTab: { flex: 1, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  modeTabActive: { backgroundColor: "#f28a24" },
  modeTabText: { fontSize: 12, fontWeight: "700", color: "#756b61" },
  modeTabTextActive: { color: "white" },
  longSheet: { flex: 1, minHeight: 0 },
  longDistanceForm: { paddingTop: 8 },
  longLocationRow: { flexDirection: "row", alignItems: "center", gap: 9, borderWidth: 1, borderColor: "#e5eaf1", borderRadius: 14, paddingHorizontal: 10, paddingTop: 9 },
  longLocationIcon: { width: 22, alignItems: "center", alignSelf: "stretch", justifyContent: "center" },
  longLocationDot: { color: "#10a276", fontSize: 14 },
  destinationDot: { color: "#ed5970", fontSize: 11 },
  longLocationSearch: { flex: 1, minWidth: 0 },
  longSwap: { zIndex: 2, alignSelf: "flex-end", marginTop: -13, marginRight: 18, marginBottom: -13, width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: "#e5eaf1", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  longSwapText: { fontSize: 19, color: "#526175" },
  popularHeader: { flexDirection: "row", justifyContent: "space-between", marginTop: 14, marginBottom: 8 },
  popularLabel: { fontSize: 10, letterSpacing: 0.7, color: "#766b60", fontWeight: "800" },
  popularHint: { color: "#93877d", fontSize: 10 },
  popularChips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  popularChip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: "#e5eaf1", backgroundColor: "#f7f8fa", alignItems: "center", justifyContent: "center" },
  popularChipText: { fontSize: 11, color: "#3e4858", fontWeight: "600" },
  longTip: { flexDirection: "row", gap: 10, marginTop: 16, padding: 12, borderRadius: 13, borderWidth: 1, borderColor: "#e5eaf1", backgroundColor: "#f8fafc" },
  tipIcon: { width: 28, height: 28, textAlign: "center", overflow: "hidden", borderRadius: 9, backgroundColor: "#fff", color: "#60738a", fontSize: 18 },
  tipCopy: { flex: 1, minWidth: 0 },
  tipTitle: { fontSize: 11, fontWeight: "700", color: "#364152" },
  tipText: { marginTop: 3, fontSize: 10, lineHeight: 15, color: "#788394" },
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
