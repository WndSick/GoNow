export function toRad(deg: number) {
  return (deg * Math.PI) / 180;
}

// Haversine distance in km.
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371; // Earth radius in km.
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;

  return 2 * R * Math.asin(Math.sqrt(a));
}

// Approx bounding box (fast filter before haversine).
export function boundingBoxKm(lat: number, lng: number, radiusKm: number) {
  // 1 degree latitude ~= 110.574 km
  const latDelta = radiusKm / 110.574;
  const lonDelta =
    radiusKm / (111.320 * Math.cos(toRad(lat === 0 ? 1e-9 : lat)));

  return {
    minLat: lat - latDelta,
    maxLat: lat + latDelta,
    minLng: lng - lonDelta,
    maxLng: lng + lonDelta,
  };
}

