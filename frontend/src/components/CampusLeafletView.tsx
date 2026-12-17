import React, { useEffect, useRef } from "react";
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { VirtualStop } from "./campusMapStops";

type MapMode = "campus" | "long-distance";
type MapStop = VirtualStop & { mode?: MapMode };
export type FocusTarget = { lat: number; lng: number; zoom?: number; key: number };

const START: [number, number] = [1.5581, 103.6382];
const icon = (kind: "pickup" | "destination" | "stop") =>
  L.divIcon({
    className: "campus-stop-icon",
    html: `<span style="display:block;width:28px;height:28px;line-height:22px;text-align:center;border:3px solid white;border-radius:50%;box-sizing:border-box;color:white;font-weight:bold;background:${kind === "pickup" ? "#16834b" : kind === "destination" ? "#2874c8" : "#f28a24"}">${kind === "pickup" ? "P" : kind === "destination" ? "D" : "•"}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });

function MapFocus({ selected, focusTarget }: { selected: MapStop | null; focusTarget: FocusTarget | null }) {
  const map = useMap();
  useEffect(() => {
    if (selected) map.flyTo([selected.lat, selected.lng], Math.max(map.getZoom(), 15), { duration: 0.5 });
  }, [map, selected]);
  useEffect(() => {
    if (focusTarget) map.flyTo([focusTarget.lat, focusTarget.lng], focusTarget.zoom ?? 15, { duration: 0.5 });
  }, [map, focusTarget]);
  return null;
}

function RouteBounds({ pickup, destination }: { pickup: MapStop | null; destination: MapStop | null }) {
  const map = useMap();
  const lastKeyRef = useRef("");
  useEffect(() => {
    if (!pickup || !destination) {
      lastKeyRef.current = "";
      return;
    }
    const key = `${pickup.lat},${pickup.lng}->${destination.lat},${destination.lng}`;
    if (key === lastKeyRef.current) return;
    lastKeyRef.current = key;
    map.fitBounds(
      [
        [pickup.lat, pickup.lng],
        [destination.lat, destination.lng],
      ],
      { padding: [45, 45], maxZoom: 16 }
    );
  }, [map, pickup, destination]);
  return null;
}

function MapTapHandler({ mode, onMapTap }: { mode: MapMode; onMapTap: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(event) {
      if (mode === "long-distance") onMapTap(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

function LocateControl({ onError }: { onError: () => void }) {
  const map = useMap();
  useMapEvents({ locationerror: onError, locationfound: (event) => map.flyTo(event.latlng, 16, { duration: 0.6 }) });
  return (
    <button
      type="button"
      title="Locate me"
      onClick={(event) => {
        event.stopPropagation();
        map.locate({ setView: false, enableHighAccuracy: true, timeout: 10000 });
      }}
      style={{ position: "absolute", zIndex: 1000, top: 12, right: 12, border: 0, borderRadius: 10, padding: "11px 13px", background: "white", color: "#75400e", fontWeight: 700, boxShadow: "0 1px 5px #0003", cursor: "pointer" }}
    >
      ◎ Locate Me
    </button>
  );
}

export default function CampusLeafletView({
  mode,
  stops,
  pickup,
  destination,
  activeStop,
  focusTarget,
  onSelect,
  onMapTap,
  onLocateError,
  onTileError,
}: {
  mode: MapMode;
  stops: VirtualStop[];
  pickup: MapStop | null;
  destination: MapStop | null;
  activeStop: MapStop | null;
  focusTarget: FocusTarget | null;
  onSelect: (stop: MapStop) => void;
  onMapTap: (lat: number, lng: number) => void;
  onLocateError: () => void;
  onTileError: () => void;
}) {
  const customPickup = pickup && !stops.some((stop) => stop.code === pickup.code);
  const customDestination = destination && !stops.some((stop) => stop.code === destination.code);

  return (
    <MapContainer center={START} zoom={15} zoomControl style={{ width: "100%", height: "100%" }}>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        eventHandlers={{ tileerror: onTileError }}
      />
      <LocateControl onError={onLocateError} />
      <MapFocus selected={activeStop} focusTarget={focusTarget} />
      <RouteBounds pickup={pickup} destination={destination} />
      <MapTapHandler mode={mode} onMapTap={onMapTap} />

      {mode === "campus" ? (
        <>
          {stops.map((stop) => (
            <Marker
              key={stop.code}
              position={[stop.lat, stop.lng]}
              icon={icon(pickup?.code === stop.code ? "pickup" : destination?.code === stop.code ? "destination" : "stop")}
              eventHandlers={{ click: () => onSelect({ ...stop, mode: "campus" }) }}
            >
              <Tooltip>{stop.name}</Tooltip>
            </Marker>
          ))}
          {customPickup && pickup && (
            <Marker position={[pickup.lat, pickup.lng]} icon={icon("pickup")}>
              <Tooltip>{pickup.name}</Tooltip>
            </Marker>
          )}
          {customDestination && destination && (
            <Marker position={[destination.lat, destination.lng]} icon={icon("destination")}>
              <Tooltip>{destination.name}</Tooltip>
            </Marker>
          )}
        </>
      ) : (
        <>
          {pickup && (
            <Marker position={[pickup.lat, pickup.lng]} icon={icon("pickup")}>
              <Tooltip>{`Pickup: ${pickup.name}`}</Tooltip>
            </Marker>
          )}
          {destination && (
            <Marker position={[destination.lat, destination.lng]} icon={icon("destination")}>
              <Tooltip>{`Drop-off: ${destination.name}`}</Tooltip>
            </Marker>
          )}
        </>
      )}

      {pickup && destination && (
        <Polyline
          positions={[
            [pickup.lat, pickup.lng],
            [destination.lat, destination.lng],
          ]}
          pathOptions={{ color: "#f28a24", weight: 5, dashArray: "8 7" }}
        />
      )}
    </MapContainer>
  );
}
