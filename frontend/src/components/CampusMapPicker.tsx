import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { WebView } from "react-native-webview";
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
type MapEvent =
  | { type: "select"; code: string }
  | { type: "mapTap"; lat: number; lng: number }
  | { type: "locate"; lat: number; lng: number }
  | { type: "locateError" }
  | { type: "tileError" };

const START = { lat: 1.5581, lng: 103.6382 };
const NativeWebView = WebView as React.ComponentType<any>;

function formatNominatim(item: NominatimItem): MapStop | null {
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const parts = item.display_name.split(",").map((part) => part.trim()).filter(Boolean);
  const title = (item.name || "").trim() || parts[0] || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  const area = parts.slice(title === parts[0] ? 1 : 0, 3).join(", ") || "Malaysia";
  return { code: `NOM-${item.place_id}`, name: title, area, lat, lng, mode: "long-distance" };
}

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
  const [longQuery, setLongQuery] = useState("");
  const [longResults, setLongResults] = useState<MapStop[]>([]);
  const [longLoading, setLongLoading] = useState(false);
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
    setLongQuery("");
    setLongResults([]);
  }, [visible, pickup, destination, initialMode]);

  const syncWebState = () => {
    web.current?.injectJavaScript(`window.setMapState(${JSON.stringify(mode)},${JSON.stringify(pickupStop)},${JSON.stringify(destinationStop)}); true;`);
  };

  useEffect(() => {
    if (visible) syncWebState();
  }, [visible, mode, pickupStop, destinationStop]);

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
        if (err?.name !== "AbortError") setError("Location search unavailable. Tap the map to pin instead.");
      } finally {
        if (!controller.signal.aborted) setLongLoading(false);
      }
    }, 350);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [visible, mode, longQuery]);

  const currentStop = active === "pickup" ? pickupStop : destinationStop;
  const filtered = useMemo(() => VIRTUAL_STOPS.filter((stop) => `${stop.name} ${stop.area} ${stop.code}`.toLowerCase().includes(query.toLowerCase())), [query]);

  const select = (stop: MapStop) => {
    if (active === "pickup") setPickupStop(stop);
    else setDestinationStop(stop);
    setError("");
    setActive(active === "pickup" ? "destination" : "pickup");
  };

  const selectLongDistance = (stop: MapStop) => {
    select(stop);
    setLongQuery("");
    setLongResults([]);
    web.current?.injectJavaScript(`window.focusPoint(${stop.lat},${stop.lng},15); true;`);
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
      if (message.type === "mapTap") {
        const coord = `${message.lat.toFixed(4)}, ${message.lng.toFixed(4)}`;
        select({
          code: `PIN-${active}-${message.lat.toFixed(5)}-${message.lng.toFixed(5)}`,
          name: `Pinned (${coord})`,
          area: coord,
          lat: message.lat,
          lng: message.lng,
          mode: "long-distance",
        });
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
            <Text style={s.subtitle}>{mode === "campus" ? "UTM Skudai · Campus Stops" : "Malaysia · Search or tap map to pin"}</Text>
          </View>
          <Pressable style={s.locate} onPress={() => web.current?.injectJavaScript("window.locateMe(); true;")}>
            <Text style={s.locateText}>◎ Locate Me</Text>
          </Pressable>
        </View>
        <View style={s.map}>
          <NativeWebView
            ref={web}
            source={{ html }}
            onLoadEnd={syncWebState}
            onMessage={onMessage}
            javaScriptEnabled
            domStorageEnabled
            geolocationEnabled
            originWhitelist={["*"]}
            onError={() => setError("Map tiles could not load. Check your internet connection.")}
          />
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
            <Text style={s.confirmText}>{mode === "campus" ? "Confirm Stops" : "Confirm Locations"}</Text>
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
