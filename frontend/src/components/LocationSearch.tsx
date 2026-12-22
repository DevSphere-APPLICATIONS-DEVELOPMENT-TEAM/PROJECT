import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { API_URL } from "../constants/api";

export interface LocationResult {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
}

const INTERCITY_LOCATIONS: LocationResult[] = [
  { name: "TBS", address: "Terminal Bersepadu Selatan, Kuala Lumpur", latitude: 3.07803, longitude: 101.7111 },
  { name: "KL Sentral", address: "Kuala Lumpur Sentral, Kuala Lumpur", latitude: 3.1343, longitude: 101.6864 },
  { name: "KLIA", address: "Kuala Lumpur International Airport, Sepang", latitude: 2.74333, longitude: 101.69806 },
  { name: "Seremban 2", address: "Seremban, Negeri Sembilan", latitude: 2.68982, longitude: 101.90766 },
  { name: "Melaka Sentral", address: "Melaka, Malaysia", latitude: 2.22167, longitude: 102.25 },
];

interface LocationSearchProps {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (text: string) => void;
  onSelect: (location: LocationResult) => void;
  error?: string;
}

export default function LocationSearch({
  label,
  value,
  placeholder,
  onChangeText,
  onSelect,
  error,
}: LocationSearchProps) {
  const [suggestions, setSuggestions] = useState<LocationResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchError, setSearchError] = useState("");

  useEffect(() => {
    const query = value.trim();
    if (query.length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      setLoading(false);
      setSearchError("");
      return;
    }

    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        setSuggestions([]);
        setSearchError("");

        let results: LocationResult[] = [];
        try {
          const response = await fetch(`${API_URL}/locations/search?q=${encodeURIComponent(query)}`, {
            signal: controller.signal,
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data?.message || `Location search failed (${response.status}).`);
          results = Array.isArray(data?.locations)
            ? data.locations.filter((item: any) =>
                typeof item?.name === "string" &&
                typeof item?.address === "string" &&
                Number.isFinite(Number(item?.latitude)) &&
                Number.isFinite(Number(item?.longitude))
              ).map((item: any) => ({
                name: item.name,
                address: item.address,
                latitude: Number(item.latitude),
                longitude: Number(item.longitude),
              }))
            : [];
        } catch (apiError) {
          if (controller.signal.aborted) return;
          const normalizedQuery = query.toLowerCase().replace(/\s+/g, " ");
          const knownPlace = INTERCITY_LOCATIONS.find((place) => place.name.toLowerCase() === normalizedQuery);
          if (knownPlace) {
            results = [knownPlace];
          } else {
            const params = new URLSearchParams({ name: query, count: "5", language: "en", countryCode: "MY" });
            const fallbackResponse = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`, { signal: controller.signal });
            const fallbackData = await fallbackResponse.json().catch(() => ({}));
            if (!fallbackResponse.ok) throw apiError;
            results = Array.isArray(fallbackData?.results) ? fallbackData.results.map((item: any) => ({
              name: item.name,
              address: [item.admin2, item.admin1, item.country].filter(Boolean).join(", "),
              latitude: Number(item.latitude),
              longitude: Number(item.longitude),
            })).filter((item: LocationResult) => Number.isFinite(item.latitude) && Number.isFinite(item.longitude)) : [];
          }
        }

        if (!controller.signal.aborted) {
          setSuggestions(results);
          setShowSuggestions(true);
          if (results.length === 0) setSearchError("No matching locations found. Try a nearby town or landmark.");
        }
      } catch (err: any) {
        if (err?.name === "AbortError" || controller.signal.aborted) return;
        setSuggestions([]);
        setShowSuggestions(true);
        setSearchError(err instanceof Error ? err.message : "Location search is unavailable. Please try again.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [value]);

  const handleSelect = (location: LocationResult) => {
    onSelect(location);
    setSuggestions([]);
    setShowSuggestions(false);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>

      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          value={value}
          placeholder={placeholder}
          placeholderTextColor="#999"
          onChangeText={(text) => {
            onChangeText(text);
            setShowSuggestions(true);
          }}
          onFocus={() => {
            if (value.trim().length >= 2) {
              setShowSuggestions(true);
            }
          }}
        />

        {loading && <ActivityIndicator size="small" color="#F28A24" />}
      </View>

      {!!(error || searchError) && <Text style={styles.errorText}>{error || searchError}</Text>}

      {showSuggestions && suggestions.length > 0 && (
        <View style={styles.suggestionContainer}>
          <FlatList
            data={suggestions}
            keyExtractor={(item, index) =>
              `${item.latitude}-${item.longitude}-${index}`
            }
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.suggestionItem}
                onPress={() => handleSelect(item)}
              >
                <Text style={styles.locationName}>{item.name}</Text>
                <Text style={styles.locationAddress}>{item.address}</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 15,
    zIndex: 100,
    elevation: 20,
    position: "relative",
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: "#444",
    marginBottom: 8,
  },
  errorText: {
    color: "#D92D20",
    fontSize: 11,
    marginTop: 5,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    height: 50,
    fontSize: 14,
    color: "#333",
  },
  suggestionContainer: {
    backgroundColor: "#FFF",
    borderRadius: 12,
    marginTop: 5,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    maxHeight: 220,
    overflow: "hidden",
    elevation: 4,
  },
  suggestionItem: {
    padding: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#F0F0F0",
  },
  locationName: {
    fontSize: 14,
    fontWeight: "600",
    color: "#333",
  },
  locationAddress: {
    fontSize: 11,
    color: "#888",
    marginTop: 4,
  },
});
