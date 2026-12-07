type Point = { latitude: number | null; longitude: number | null }

/** Straight-line metres from the authorized location to the recorded destination. */
export function calculateCustomerDistance(
  location: Point,
  destination: {
    destination_latitude: number | null
    destination_longitude: number | null
  } | null,
): number | null {
  const values = [
    location.latitude,
    location.longitude,
    destination?.destination_latitude,
    destination?.destination_longitude,
  ]
  if (
    values.some((value) => typeof value !== "number" || !Number.isFinite(value))
  )
    return null
  const [lat, lon, targetLat, targetLon] = values as number[]
  if (
    Math.abs(lat) > 90 ||
    Math.abs(targetLat) > 90 ||
    Math.abs(lon) > 180 ||
    Math.abs(targetLon) > 180
  )
    return null
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const a =
    Math.sin(radians(targetLat - lat) / 2) ** 2 +
    Math.cos(radians(lat)) *
      Math.cos(radians(targetLat)) *
      Math.sin(radians(targetLon - lon) / 2) ** 2
  // Clamp floating-point error at antipodal points. Round to 100 m: GPS is approximate.
  return (
    Math.round((6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, a)))) / 100) * 100
  )
}
