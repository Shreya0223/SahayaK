/**
 * Coarse geography for the public challenge map.
 *
 * Privacy rule: SahayaK never stores or publishes exact reporter coordinates.
 * The map plots a *district centroid* (with a small deterministic jitter so
 * markers don't stack) and the submission flow strips coordinates and house
 * numbers before storage. District-level is as precise as this layer gets.
 */

export interface DistrictInfo {
  name: string
  lat: number
  lng: number
}

export const DISTRICTS: DistrictInfo[] = [
  { name: 'Ranchi', lat: 23.3441, lng: 85.3096 },
  { name: 'Dhanbad', lat: 23.7957, lng: 86.4304 },
  { name: 'Bokaro', lat: 23.6693, lng: 86.1511 },
  { name: 'Dumka', lat: 24.2679, lng: 87.2497 },
  { name: 'Hazaribagh', lat: 23.9925, lng: 85.3637 },
  { name: 'East Singhbhum', lat: 22.8046, lng: 86.2029 },
  { name: 'Deoghar', lat: 24.4823, lng: 86.6948 },
  { name: 'Giridih', lat: 24.185, lng: 86.3 },
  { name: 'Ramgarh', lat: 23.63, lng: 85.56 },
  { name: 'Chatra', lat: 24.206, lng: 84.87 },
  { name: 'Koderma', lat: 24.47, lng: 85.59 },
  { name: 'Pakur', lat: 24.63, lng: 87.85 },
  { name: 'Sahibganj', lat: 25.24, lng: 87.64 },
  { name: 'Godda', lat: 24.83, lng: 87.21 },
  { name: 'Jamtara', lat: 23.96, lng: 86.8 },
  { name: 'Latehar', lat: 23.74, lng: 84.5 },
  { name: 'Lohardaga', lat: 23.43, lng: 84.68 },
  { name: 'Gumla', lat: 23.04, lng: 84.54 },
  { name: 'Simdega', lat: 22.61, lng: 84.5 },
  { name: 'Khunti', lat: 23.07, lng: 85.28 },
  { name: 'Palamu', lat: 24.03, lng: 84.07 },
  { name: 'Garhwa', lat: 24.16, lng: 83.81 },
  { name: 'West Singhbhum', lat: 22.55, lng: 85.8 },
  { name: 'Saraikela Kharsawan', lat: 22.7, lng: 85.93 },
]

const ALIASES: Record<string, string> = {
  jamshedpur: 'East Singhbhum',
  chaibasa: 'West Singhbhum',
  'saraikela': 'Saraikela Kharsawan',
  'kharsawan': 'Saraikela Kharsawan',
  daltonganj: 'Palamu',
  medininagar: 'Palamu',
  'hazaribag': 'Hazaribagh',
}

const BY_LOWER = new Map(DISTRICTS.map((d) => [d.name.toLowerCase(), d]))

/** Read a district from a free-text location without trusting precise detail. */
export function districtOf(location: string): DistrictInfo | null {
  const text = location.toLowerCase()
  for (const [alias, name] of Object.entries(ALIASES)) {
    if (text.includes(alias)) return BY_LOWER.get(name.toLowerCase()) ?? null
  }
  for (const d of DISTRICTS) {
    if (text.includes(d.name.toLowerCase())) return d
  }
  return null
}

export function districtName(location: string): string | null {
  return districtOf(location)?.name ?? null
}

/** Deterministic 0..1 hash so each problem sits at a stable, slightly offset point. */
function hash01(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 10000) / 10000
}

/**
 * District centroid plus at most ±0.03° jitter (~3 km). This is intentionally
 * coarse: it must never reveal a house, farm plot or reporter.
 */
export function coarsePoint(id: string, location: string): { lat: number; lng: number; district: string } | null {
  const d = districtOf(location)
  if (!d) return null
  const jx = (hash01(`${id}:x`) - 0.5) * 0.06
  const jy = (hash01(`${id}:y`) - 0.5) * 0.06
  return { lat: d.lat + jy, lng: d.lng + jx, district: d.name }
}
