import React, { useEffect } from "react";
import { View, Text, StyleSheet } from "react-native";

type Spot = { code: string; lat: number; lng: number };

// Add more zones here later, each with its own coordinates.
const SPOTS: Spot[] = [
  { code: "N28A", lat: 1.5644418193640472, lng: 103.63803995352632 },
];

type Props = { onSelect: (code: string) => void };

const MAP_HTML = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>html, body, #map { height: 100%; margin: 0; }</style>
</head>
<body>
  <div id="map"></div>
  <script>
    var spots = ${JSON.stringify(SPOTS)};
    var map = L.map('map').setView([spots[0].lat, spots[0].lng], 17);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);
    spots.forEach(function (s) {
      L.marker([s.lat, s.lng])
        .addTo(map)
        .bindTooltip(s.code)
        .on('click', function () {
          parent.postMessage({ type: 'campus-spot', code: s.code }, '*');
        });
    });
  </script>
</body>
</html>
`;

export default function CampusMapPicker({ onSelect }: Props) {
  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.data && event.data.type === "campus-spot") {
        onSelect(event.data.code);
      }
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [onSelect]);

  return (
    <View style={styles.wrapper}>
      <Text style={styles.hint}>Tap a location on the map</Text>
      <iframe
        srcDoc={MAP_HTML}
        style={{ width: "100%", height: 350, border: 0, borderRadius: 10 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 20,
    backgroundColor: "white",
    borderRadius: 15,
    padding: 10,
  },
  hint: {
    marginBottom: 8,
    fontWeight: "bold",
  },
});