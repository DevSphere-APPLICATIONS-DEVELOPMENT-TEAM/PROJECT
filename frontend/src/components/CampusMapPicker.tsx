import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { WebView } from "react-native-webview";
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

type MapEvent =
  | { type: "select"; code: string }
  | { type: "locate"; lat: number; lng: number }
  | { type: "locateError" }
  | { type: "tileError" };

const START = { lat: 1.5581, lng: 103.6382 };
const NativeWebView = WebView as React.ComponentType<any>;

function mapHtml() {
  const stops = JSON.stringify(VIRTUAL_STOPS);
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><style>html,body,#map{height:100%;width:100%;margin:0}.leaflet-div-icon{background:none;border:0}.pin{width:27px;height:27px;border:3px solid white;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#f28a24;box-shadow:0 2px 8px #4448}.pin span{display:block;transform:rotate(45deg);font:700 10px Arial;color:white;text-align:center;line-height:22px}.pin.pickup{background:#16834b}.pin.destination{background:#2874c8}</style></head><body><div id="map"></div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><script>const stops=${stops};const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const map=L.map('map',{zoomControl:false}).setView([${START.lat},${START.lng}],15);const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);tiles.on('tileerror',()=>window.ReactNativeWebView.postMessage(JSON.stringify({type:'tileError'})));L.control.zoom({position:'topright'}).addTo(map);let state={mode:'campus',pickup:null,destination:null},route=null,lastRouteKey='';let markers=[];function addPin(lat,lng,role,label,code){const glyph=role==='pickup'?'P':role==='destination'?'D':'•';const icon=L.divIcon({className:'',html:'<div class="pin '+role+'"><span>'+glyph+'</span></div>',iconSize:[27,27],iconAnchor:[13,25]});const m=L.marker([lat,lng],{icon}).addTo(map).bindTooltip(esc(label));if(code){m.on('click',()=>window.ReactNativeWebView.postMessage(JSON.stringify({type:'select',code})))}markers.push(m)}function draw(){markers.forEach(m=>m.remove());markers=[];const p=state.pickup,d=state.destination;if(state.mode==='campus'){stops.forEach(s=>{const role=p&&p.code===s.code?'pickup':d&&d.code===s.code?'destination':'';addPin(s.lat,s.lng,role,s.name,s.code)});if(p&&!stops.some(s=>s.code===p.code))addPin(p.lat,p.lng,'pickup',p.name,null);if(d&&!stops.some(s=>s.code===d.code))addPin(d.lat,d.lng,'destination',d.name,null)}else{if(p)addPin(p.lat,p.lng,'pickup','Pickup: '+p.name,null);if(d)addPin(d.lat,d.lng,'destination','Drop-off: '+d.name,null)}if(route){route.remove();route=null}if(p&&d){route=L.polyline([[p.lat,p.lng],[d.lat,d.lng]],{color:'#f28a24',weight:5,opacity:.9,dashArray:'8 7'}).addTo(map);const key=p.lat+','+p.lng+'->'+d.lat+','+d.lng;if(key!==lastRouteKey){lastRouteKey=key;map.fitBounds(route.getBounds().pad(.4),{maxZoom:16})}}else{lastRouteKey=''}}map.on('click',e=>{if(state.mode==='long-distance'){window.ReactNativeWebView.postMessage(JSON.stringify({type:'mapTap',lat:e.latlng.lat,lng:e.latlng.lng}))}});window.setMapState=(mode,pickup,destination)=>{state={mode,pickup,destination};draw()};window.focusPoint=(lat,lng,zoom)=>{map.flyTo([lat,lng],zoom||15,{duration:.5})};window.locateMe=()=>{if(!navigator.geolocation){window.ReactNativeWebView.postMessage(JSON.stringify({type:'locateError'}));return}navigator.geolocation.getCurrentPosition(p=>{map.setView([p.coords.latitude,p.coords.longitude],16);window.ReactNativeWebView.postMessage(JSON.stringify({type:'locate',lat:p.coords.latitude,lng:p.coords.longitude}))},()=>window.ReactNativeWebView.postMessage(JSON.stringify({type:'locateError'})),{enableHighAccuracy:true,timeout:10000})};draw();</script></body></html>`;
}

export default function CampusMapPicker({ visible, pickup = "", destination = "", initialMode = "campus", onClose, onConfirm }: Props) {
  const web = useRef<any>(null);
  const [mode, setMode] = useState<MapMode>(initialMode);
  const [pickupStop, setPickupStop] = useState<MapStop | null>(null);
  const [destinationStop, setDestinationStop] = useState<MapStop | null>(null);
  const [active, setActive] = useState<"pickup" | "destination">("pickup");
  const [query, setQuery] = useState("");
  const [longPickupText, setLongPickupText] = useState("");
  const [longDestinationText, setLongDestinationText] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible) return;
    const foundPickup = VIRTUAL_STOPS.find((stop) => stop.name.toLowerCase() === pickup.toLowerCase());
    const foundDest = VIRTUAL_STOPS.find((stop) => stop.name.toLowerCase() === destination.toLowerCase());
    setMode(initialMode);
    setPickupStop(foundPickup ? { ...foundPickup, mode: "campus" } : null);
    setDestinationStop(foundDest ? { ...foundDest, mode: "campus" } : null);
    setActive(pickup ? "destination" : "pickup");
    setError("");
    setQuery("");
    setLongPickupText(foundPickup?.name || "");
    setLongDestinationText(foundDest?.name || "");
  }, [visible, pickup, destination, initialMode]);

  const syncWebState = () => {
    web.current?.injectJavaScript(`window.setMapState(${JSON.stringify(mode)},${JSON.stringify(pickupStop)},${JSON.stringify(destinationStop)}); true;`);
  };

  useEffect(() => {
    if (visible) syncWebState();
  }, [visible, mode, pickupStop, destinationStop]);

  const currentStop = active === "pickup" ? pickupStop : destinationStop;
  const filtered = useMemo(() => VIRTUAL_STOPS.filter((stop) => `${stop.name} ${stop.area} ${stop.code}`.toLowerCase().includes(query.toLowerCase())), [query]);

  const select = (stop: MapStop) => {
    if (active === "pickup") setPickupStop(stop);
    else setDestinationStop(stop);
    setError("");
    setActive(active === "pickup" ? "destination" : "pickup");
  };

  const toLongDistanceStop = (location: LocationResult): MapStop => ({
    code: `PHOTON-${location.latitude}-${location.longitude}`,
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
    if (nextMode === "campus") web.current?.injectJavaScript(`window.focusPoint(${START.lat},${START.lng},15); true;`);
  };

  const onMessage = (event: { nativeEvent: { data: string } }) => {
    try {
      const message = JSON.parse(event.nativeEvent.data) as MapEvent;
      if (message.type === "select") {
        const stop = VIRTUAL_STOPS.find((item) => item.code === message.code);
        if (stop) select({ ...stop, mode: "campus" });
      }
      if (message.type === "locateError") setError("Location unavailable. Check location permissions and try again.");
      if (message.type === "tileError") setError("Some map tiles could not load. Check your internet connection.");
    } catch {
      setError("The map could not read that selection.");
    }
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
  const html = useMemo(mapHtml, []);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={s.screen}>
        <View style={s.header}>
          <Pressable style={s.close} onPress={onClose}><Text style={s.closeText}>‹</Text></Pressable>
          <View>
            <Text style={s.title}>{mode === "campus" ? "Choose your stops" : "Long distance trip"}</Text>
            <Text style={s.subtitle}>{mode === "campus" ? "UTM Skudai · Campus Stops" : "Intercity pickup & drop-off"}</Text>
          </View>
          {mode === "campus" && <Pressable style={s.locate} onPress={() => web.current?.injectJavaScript("window.locateMe(); true;")}><Text style={s.locateText}>◎ Locate Me</Text></Pressable>}
        </View>
        <View style={s.modeRow}>
          <Pressable style={[s.modeTab, mode === "campus" && s.modeTabActive]} onPress={() => switchMode("campus")}>
            <Text style={[s.modeTabText, mode === "campus" && s.modeTabTextActive]}>Campus</Text>
          </Pressable>
          <Pressable style={[s.modeTab, mode === "long-distance" && s.modeTabActive]} onPress={() => switchMode("long-distance")}>
            <Text style={[s.modeTabText, mode === "long-distance" && s.modeTabTextActive]}>Long Distance</Text>
          </Pressable>
        </View>
        {mode === "campus" && <View style={s.map}><NativeWebView ref={web} source={{ html }} onLoadEnd={syncWebState} onMessage={onMessage} javaScriptEnabled domStorageEnabled geolocationEnabled originWhitelist={["*"]} onError={() => setError("Map tiles could not load. Check your internet connection.")} /></View>}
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
          </View> : (
            <View style={s.longDistanceForm}>
              <View style={[s.longLocationRow, s.pickupLocationRow]}>
                <View style={s.longLocationIcon}><Text style={s.longLocationDot}>●</Text></View>
                <View style={s.longLocationSearch}>
                  <LocationSearch label="Pickup location" value={longPickupText} placeholder="e.g. Seremban Sentral" onChangeText={(text) => { setLongPickupText(text); setPickupStop(null); setActive("pickup"); }} onSelect={(location) => selectLongLocation("pickup", location)} />
                </View>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Swap pickup and drop-off" style={s.longSwap} onPress={() => { setPickupStop(destinationStop); setDestinationStop(pickupStop); setLongPickupText(longDestinationText); setLongDestinationText(longPickupText); setActive("pickup"); setError(""); }}><Text style={s.longSwapText}>⇅</Text></Pressable>
              <View style={[s.longLocationRow, s.destinationLocationRow]}>
                <View style={s.longLocationIcon}><Text style={[s.longLocationDot, s.destinationDot]}>■</Text></View>
                <View style={s.longLocationSearch}>
                  <LocationSearch label="Drop-off location" value={longDestinationText} placeholder="e.g. KL Sentral / TBS" onChangeText={(text) => { setLongDestinationText(text); setDestinationStop(null); setActive("destination"); }} onSelect={(location) => selectLongLocation("destination", location)} />
                </View>
              </View>
              <View style={s.popularHeader}><Text style={s.popularLabel}>POPULAR INTERCITY POINTS</Text><Text style={s.popularHint}>Tap to fill</Text></View>
              <View style={s.popularChips}>{["TBS", "KL Sentral", "KLIA", "Seremban 2", "Melaka Sentral"].map((place) => <Pressable key={place} style={s.popularChip} onPress={() => fillPopularPlace(place)}><Text style={s.popularChipText}>{place}</Text></Pressable>)}</View>
              <View style={s.longTip}><Text style={s.tipIcon}>⌖</Text><View style={s.tipCopy}><Text style={s.tipTitle}>Fast intercity search</Text><Text style={s.tipText}>Type any station, mall, or town — no map needed for long distance carpool.</Text></View></View>
            </View>
          )}
          {mode === "campus" ? (
            <>
              <TextInput value={query} onChangeText={setQuery} placeholder={`Search ${active === "pickup" ? "pickup" : "drop-off"} campus stops`} style={s.search} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.stops}>
                {filtered.map((stop) => (
                  <Pressable key={stop.code} style={[s.stop, currentStop?.code === stop.code && s.stopOn]} onPress={() => select({ ...stop, mode: "campus" })}>
                    <Text style={s.stopName}>{stop.name}</Text>
                    <Text style={s.stopArea}>{stop.area}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}
          <Text style={s.route} numberOfLines={2}>
            {pickupStop?.name || "Pickup"} → {destinationStop?.name || "Drop-off"}
            {distance ? `  ·  ${(distance / 1000).toFixed(1)} km approx.` : ""}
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
  screen: { flex: 1, backgroundColor: "#f8f6f2" },
  header: { height: 66, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, backgroundColor: "white" },
  close: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#fff2e3", alignItems: "center", justifyContent: "center" },
  closeText: { fontSize: 30, color: "#a15b17", lineHeight: 34 },
  title: { fontSize: 17, fontWeight: "800", color: "#292929" },
  subtitle: { fontSize: 11, color: "#82796f", marginTop: 2 },
  locate: { marginLeft: "auto", paddingHorizontal: 12, minHeight: 40, borderRadius: 12, backgroundColor: "#fff5e9", justifyContent: "center" },
  locateText: { fontSize: 12, fontWeight: "700", color: "#93500f" },
  map: { flex: 1, minHeight: 180 },
  sheet: { backgroundColor: "white", padding: 14, paddingBottom: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  longSheet: { flex: 1 },
  longDistanceForm: { flex: 1, paddingTop: 10 },
  longLocationRow: { flexDirection: "row", alignItems: "center", gap: 9, borderWidth: 1, borderColor: "#e5eaf1", borderRadius: 14, paddingHorizontal: 10, paddingTop: 9 },
  pickupLocationRow: { borderBottomLeftRadius: 7, borderBottomRightRadius: 7 },
  destinationLocationRow: { marginTop: 9 },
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
  tipIcon: { width: 28, height: 28, textAlign: "center", textAlignVertical: "center", overflow: "hidden", borderRadius: 9, backgroundColor: "#fff", color: "#60738a", fontSize: 18 },
  tipCopy: { flex: 1, minWidth: 0 },
  tipTitle: { fontSize: 11, fontWeight: "700", color: "#364152" },
  tipText: { marginTop: 3, fontSize: 10, lineHeight: 15, color: "#788394" },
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
  search: { height: 42, borderRadius: 10, borderWidth: 1, borderColor: "#eee7df", marginTop: 10, paddingHorizontal: 12, fontSize: 13 },
  searchWrap: { flexDirection: "row", alignItems: "center", borderRadius: 10, borderWidth: 1, borderColor: "#eee7df", marginTop: 10, paddingRight: 10 },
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
