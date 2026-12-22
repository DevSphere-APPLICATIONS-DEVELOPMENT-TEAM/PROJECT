
const INTERCITY_POINTS = [
  { aliases: ["tbs", "terminal bersepadu selatan"], name: "TBS", address: "Terminal Bersepadu Selatan, Kuala Lumpur", latitude: 3.07803, longitude: 101.7111 },
  { aliases: ["kl sentral", "kuala lumpur sentral"], name: "KL Sentral", address: "Kuala Lumpur Sentral, Kuala Lumpur", latitude: 3.1343, longitude: 101.6864 },
  { aliases: ["klia", "kuala lumpur international airport"], name: "KLIA", address: "Kuala Lumpur International Airport, Sepang", latitude: 2.74333, longitude: 101.69806 },
  { aliases: ["seremban 2"], name: "Seremban 2", address: "Seremban, Negeri Sembilan", latitude: 2.68982, longitude: 101.90766 },
  { aliases: ["melaka sentral", "malacca sentral"], name: "Melaka Sentral", address: "Melaka, Malaysia", latitude: 2.22167, longitude: 102.25 },
];

const searchWithOpenMeteo = async (query) => {
  const params = new URLSearchParams({ name: query, count: "5", language: "en", countryCode: "MY" });
  const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`);
  if (!response.ok) throw new Error(`Fallback location service returned ${response.status}.`);
  const data = await response.json();
  return (Array.isArray(data.results) ? data.results : []).map((item) => ({
    name: item.name,
    address: [item.admin2, item.admin1, item.country].filter(Boolean).join(", "),
    longitude: item.longitude,
    latitude: item.latitude,
  }));
};

const searchLocations = async (req, res) => {
  const query = req.query.q?.trim();

  if (!query || query.length < 2) {
    return res.status(400).json({ message: "Please enter at least 2 characters." });
  }

  try {
    const params = new URLSearchParams({
      q: query,
      limit: "10",
      lang: "en",
      countrycode: "MY",
      lat: "2.7258",
      lon: "101.9424",
    });
    const response = await fetch(`https://photon.komoot.io/api/?${params}`, {
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error(`Photon returned ${response.status}.`);
    const data = await response.json();
    const locations = (Array.isArray(data.features) ? data.features : []).flatMap((feature) => {
      const coordinates = feature.geometry?.coordinates;
      if (!Array.isArray(coordinates) || coordinates.length < 2) return [];
      const p = feature.properties || {};
      return [{
        name: p.name || p.city || "Unknown location",
        address: [p.street, p.district, p.city, p.state, p.postcode, p.country].filter(Boolean).join(", "),
        longitude: coordinates[0],
        latitude: coordinates[1],
      }];
    });
    if (locations.length) return res.status(200).json({ locations });
  } catch (error) {
    console.warn("Photon location search unavailable; using fallback:", error.message);
  }

  try {
    const normalizedQuery = query.toLowerCase().replace(/\s+/g, " ");
    const popularMatch = INTERCITY_POINTS.find((point) => point.aliases.includes(normalizedQuery));
    const locations = popularMatch ? [popularMatch] : await searchWithOpenMeteo(query);
    return res.status(200).json({ locations });
  } catch (error) {
    console.error("Location search error:", error.message);
    return res.status(502).json({ message: "Location search is unavailable right now. Please try again." });
  }
};

module.exports = {
  searchLocations,
};
