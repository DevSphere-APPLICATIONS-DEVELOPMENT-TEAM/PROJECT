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

export interface LocationResult {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
}

interface LocationSearchProps {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (text: string) => void;
  onSelect: (location: LocationResult) => void;
  error?: string;
}

const PHOTON_URL = "https://photon.komoot.io/api";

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

  useEffect(() => {
    const query = value.trim();
    if (query.length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        setLoading(true);

        const params = new URLSearchParams({
          q: query,
          limit: "5",
          countrycode: "MY",
          lat: "2.7258",
          lon: "101.9424",
          lang: "en",
        });

        const response = await fetch(`${PHOTON_URL}?${params.toString()}`, {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Photon error: ${response.status}`);
        }

        const data = await response.json();
        const features = Array.isArray(data?.features) ? data.features : [];

        const results: LocationResult[] = features
          .map((feature: any) => {
            const coords = feature?.geometry?.coordinates;
            if (!Array.isArray(coords) || coords.length < 2) return null;

            const [longitude, latitude] = coords;
            if (typeof latitude !== "number" || typeof longitude !== "number") {
              return null;
            }

            const props = feature?.properties ?? {};
            const name =
              props.name ||
              [props.housenumber, props.street].filter(Boolean).join(" ") ||
              props.district ||
              props.city ||
              "Unknown location";

            const address =
              [props.street, props.district, props.city, props.state, props.postcode]
                .filter(Boolean)
                .join(", ") ||
              props.country ||
              "Malaysia";

            return {
              name,
              address,
              latitude,
              longitude,
            };
          })
          .filter((item: LocationResult | null): item is LocationResult => item !== null);

        if (!controller.signal.aborted) {
          setSuggestions(results);
          setShowSuggestions(true);
        }
      } catch (err: any) {
        if (err?.name === "AbortError" || controller.signal.aborted) return;
        setSuggestions([]);
        setShowSuggestions(false);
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

      {!!error && <Text style={styles.errorText}>{error}</Text>}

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
