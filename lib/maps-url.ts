/** Extract lat/lng from a Google Maps URL without calling the API. */

const PATTERNS: RegExp[] = [
  /!3d(-?\d+\.?\d*)!4d(-?\d+\.?\d*)/,
  /@(-?\d+\.?\d*),\s*(-?\d+\.?\d*)/,
  /[?&](?:q|query)=(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)/i,
  /[?&]ll=(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)/i,
  /[?&](?:destination|daddr)=(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)/i,
  /[?&]center=(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)/i,
];

const PLACE_NAME = /\/maps\/place\/([^/@]+)/;

export function extractMapsCoords(
  url: string,
): { lat: number; lng: number; place_name: string | null } | null {
  const decoded = decodeURIComponent(url.trim());
  for (const pattern of PATTERNS) {
    const m = pattern.exec(decoded);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      const nameMatch = PLACE_NAME.exec(decoded);
      const place_name = nameMatch
        ? decodeURIComponent(nameMatch[1].replace(/\+/g, " ")).trim() || null
        : null;
      return { lat, lng, place_name };
    }
  }
  return null;
}

export function isMapsShortLink(url: string): boolean {
  try {
    const host = new URL(
      url.trim().startsWith("http") ? url.trim() : `https://${url.trim()}`,
    ).hostname.toLowerCase();
    return host === "maps.app.goo.gl" || host === "goo.gl";
  } catch {
    return false;
  }
}
