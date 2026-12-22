export const buildOpenStreetMapUrl = ({ latitude, longitude, address } = {}) => {
  const lat = latitude !== null && latitude !== undefined && latitude !== "" ? Number(latitude) : null;
  const lng = longitude !== null && longitude !== undefined && longitude !== "" ? Number(longitude) : null;

  if (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  ) {
    return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lng)}#map=16/${encodeURIComponent(lat)}/${encodeURIComponent(lng)}`;
  }

  const query = typeof address === "string" ? address.trim() : "";
  if (query && !query.toLowerCase().startsWith("demo entry")) {
    return `https://www.openstreetmap.org/search?query=${encodeURIComponent(query)}`;
  }

  return null;
};

export const formatCoordinates = (latitude, longitude) => {
  const lat = latitude !== null && latitude !== undefined && latitude !== "" ? Number(latitude) : null;
  const lng = longitude !== null && longitude !== undefined && longitude !== "" ? Number(longitude) : null;
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }
  return "";
};
