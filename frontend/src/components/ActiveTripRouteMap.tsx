import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { ActiveTripRouteProps, useTripRoutePoints } from "./activeTripRoute";

export default function ActiveTripRouteMap({ pickup, destination, liveLocation }: ActiveTripRouteProps) {
  const { points, error } = useTripRoutePoints(pickup, destination);
  if (!points) return <View style={styles.fallback}>{error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color="#F28A24" />}</View>;
  const from = JSON.stringify(points.pickup).replace(/</g, "\\u003c");
  const to = JSON.stringify(points.destination).replace(/</g, "\\u003c");
  const current = liveLocation && Number.isFinite(liveLocation.latitude) && Number.isFinite(liveLocation.longitude) ? JSON.stringify(liveLocation) : "null";
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><style>html,body,#map{height:100%;width:100%;margin:0}.pin{width:30px;height:30px;border:3px solid white;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font:bold 12px Arial;box-shadow:0 2px 7px #0005}.p{background:#16834b}.d{background:#2874c8}.c{background:#805ad5}</style></head><body><div id="map"></div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><script>const p=${from},d=${to},c=${current};const map=L.map('map',{zoomControl:true,scrollWheelZoom:false}).setView([(p.latitude+d.latitude)/2,(p.longitude+d.longitude)/2],8);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);const pin=(label,cls)=>L.divIcon({className:'',html:'<div class="pin '+cls+'">'+label+'</div>',iconSize:[30,30],iconAnchor:[15,15]});const a=[p.latitude,p.longitude],b=[d.latitude,d.longitude];L.marker(a,{icon:pin('P','p')}).addTo(map).bindPopup('Pickup: '+p.name);L.marker(b,{icon:pin('D','d')}).addTo(map).bindPopup('Destination: '+d.name);const path=L.polyline([a,b],{color:'#f28a24',weight:5,dashArray:'9 7'}).addTo(map);fetch('https://router.project-osrm.org/route/v1/driving/'+p.longitude+','+p.latitude+';'+d.longitude+','+d.latitude+'?overview=full&geometries=geojson').then(r=>r.json()).then(data=>{const route=data.routes&&data.routes[0];if(route&&route.geometry&&route.geometry.coordinates)path.setLatLngs(route.geometry.coordinates.map(([lng,lat])=>[lat,lng]))}).catch(()=>{});const bounds=[a,b];if(c){const v=[c.latitude,c.longitude];L.marker(v,{icon:pin('•','c')}).addTo(map).bindPopup('Driver location');bounds.push(v)}map.fitBounds(bounds,{padding:[24,24]});</script></body></html>`;
  return <View style={styles.container}><WebView originWhitelist={["*"]} source={{ html }} javaScriptEnabled domStorageEnabled style={styles.map} /></View>;
}

const styles = StyleSheet.create({
  container: { height: 220, width: "100%", overflow: "hidden", borderRadius: 12, borderWidth: 1, borderColor: "#E8DDD0" },
  map: { flex: 1, backgroundColor: "#F3F0EB" },
  fallback: { height: 100, justifyContent: "center", alignItems: "center", padding: 12 },
  error: { color: "#8A5A36", fontSize: 12, textAlign: "center" },
});
