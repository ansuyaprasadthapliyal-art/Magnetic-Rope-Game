import type { WorkerKeyValueStore } from '@mrg/database/worker';

export type RegionHint =
  | 'wnam'
  | 'enam'
  | 'sam'
  | 'weur'
  | 'eeur'
  | 'apac'
  | 'apac-ne'
  | 'apac-se'
  | 'oc'
  | 'afr'
  | 'me';

// get(idFromName(...)) preserves the named object on the pinned workerd runtime.
export function roomRelay(namespace: DurableObjectNamespace, roomId: string, hint: RegionHint | null) {
  return namespace.get(namespace.idFromName(roomId), hint ? { locationHint: hint } : undefined);
}

const REGION_HINTS: RegionHint[] = [
  'wnam',
  'enam',
  'sam',
  'weur',
  'eeur',
  'apac',
  'apac-ne',
  'apac-se',
  'oc',
  'afr',
  'me',
];

interface CfGeo {
  country?: string;
  region?: string;
  continent?: string;
  city?: string;
  latitude?: string | number;
  longitude?: string | number;
  timezone?: string;
}

interface RegionCenter {
  lat: number;
  lon: number;
}

const REGION_CENTERS: Record<RegionHint, RegionCenter> = {
  wnam: { lat: 37, lon: -122 },
  enam: { lat: 40, lon: -75 },
  sam: { lat: -15, lon: -60 },
  weur: { lat: 50, lon: 5 },
  eeur: { lat: 50, lon: 25 },
  apac: { lat: 20, lon: 105 },
  'apac-ne': { lat: 36, lon: 138 },
  'apac-se': { lat: -5, lon: 118 },
  oc: { lat: -30, lon: 145 },
  afr: { lat: 0, lon: 20 },
  me: { lat: 25, lon: 45 },
};

const COUNTRY_HINTS: Record<string, RegionHint> = {
  // North America
  US: 'enam',
  CA: 'enam',
  MX: 'enam',
  // Europe
  GB: 'weur',
  IE: 'weur',
  FR: 'weur',
  DE: 'weur',
  NL: 'weur',
  BE: 'weur',
  CH: 'weur',
  AT: 'weur',
  ES: 'weur',
  PT: 'weur',
  IT: 'weur',
  DK: 'weur',
  SE: 'weur',
  NO: 'weur',
  FI: 'weur',
  IS: 'weur',
  PL: 'eeur',
  CZ: 'eeur',
  SK: 'eeur',
  HU: 'eeur',
  RO: 'eeur',
  BG: 'eeur',
  GR: 'eeur',
  HR: 'eeur',
  SI: 'eeur',
  RS: 'eeur',
  UA: 'eeur',
  BY: 'eeur',
  RU: 'eeur',
  // Middle East
  AE: 'me',
  SA: 'me',
  QA: 'me',
  KW: 'me',
  BH: 'me',
  OM: 'me',
  YE: 'me',
  IL: 'me',
  JO: 'me',
  LB: 'me',
  SY: 'me',
  IQ: 'me',
  IR: 'me',
  TR: 'me',
  // Africa
  EG: 'afr',
  MA: 'afr',
  DZ: 'afr',
  TN: 'afr',
  LY: 'afr',
  NG: 'afr',
  GH: 'afr',
  KE: 'afr',
  ET: 'afr',
  TZ: 'afr',
  ZA: 'afr',
  // South America
  BR: 'sam',
  AR: 'sam',
  CL: 'sam',
  CO: 'sam',
  PE: 'sam',
  UY: 'sam',
  PY: 'sam',
  EC: 'sam',
  VE: 'sam',
  // Oceania
  AU: 'oc',
  NZ: 'oc',
  FJ: 'oc',
  PG: 'oc',
  // Asia
  IN: 'apac',
  PK: 'apac',
  BD: 'apac',
  NP: 'apac',
  LK: 'apac',
  AF: 'apac',
  CN: 'apac',
  HK: 'apac',
  TW: 'apac',
  SG: 'apac-se',
  MY: 'apac-se',
  ID: 'apac-se',
  TH: 'apac-se',
  VN: 'apac-se',
  PH: 'apac-se',
  KH: 'apac-se',
  LA: 'apac-se',
  MM: 'apac',
  MN: 'apac-ne',
  JP: 'apac-ne',
  KR: 'apac-ne',
};

const CONTINENT_HINTS: Record<string, RegionHint> = {
  NA: 'enam',
  EU: 'weur',
  AF: 'afr',
  AS: 'apac',
  OC: 'oc',
  SA: 'sam',
  AN: 'sam',
};

const WEST_REGION_PATTERN =
  /(california|oregon|washington|alaska|hawaii|nevada|arizona|utah|idaho|montana|wyoming|colorado|new mexico|british columbia|alberta|yukon|northwest territories)/i;

const TIMEZONE_HINTS: Array<[RegExp, RegionHint]> = [
  [/^America\/(Los_Angeles|San_Francisco|Vancouver|Seattle|Denver|Phoenix)/i, 'wnam'],
  [/^America\/(New_York|Chicago|Toronto|Montreal|Boston)/i, 'enam'],
  [/^America\/(Sao_Paulo|Argentina|Bogota|Lima)/i, 'sam'],
  [/^Europe\//i, 'weur'],
  [/^Africa\//i, 'afr'],
  [/^Asia\/(Tokyo|Seoul)/i, 'apac-ne'],
  [/^Asia\/(Singapore|Jakarta|Bangkok|Ho_Chi_Minh|Manila)/i, 'apac-se'],
  [/^Asia\//i, 'apac'],
  [/^(Australia|Pacific\/Auckland)/i, 'oc'],
];

export function getRequestGeo(request: Request): CfGeo | null {
  const cf = (request as Request & { cf?: CfGeo | null }).cf;
  return cf && typeof cf === 'object' ? cf : null;
}

function isRegionHint(value: string | null): value is RegionHint {
  return Boolean(value) && REGION_HINTS.includes(value as RegionHint);
}

function normalizeHint(value: string | null | undefined): RegionHint | null {
  if (!value) return null;
  return isRegionHint(value) ? value : null;
}

export function hintForGeo(geo: CfGeo | null | undefined): RegionHint | null {
  if (!geo) return null;

  const country = String(geo.country ?? '').trim().toUpperCase();
  const region = String(geo.region ?? '');
  const continent = String(geo.continent ?? '').trim().toUpperCase();

  if (country === 'US' || country === 'CA' || country === 'MX') {
    const longitude = Number(geo.longitude);
    if (Number.isFinite(longitude) && longitude <= -100) return 'wnam';
    if (WEST_REGION_PATTERN.test(region)) return 'wnam';
    return 'enam';
  }

  const countryHint = COUNTRY_HINTS[country];
  if (countryHint) return countryHint;

  const continentHint = CONTINENT_HINTS[continent];
  if (continentHint) return continentHint;

  const timezone = String(geo.timezone ?? '');
  for (const [pattern, hint] of TIMEZONE_HINTS) {
    if (pattern.test(timezone)) return hint;
  }

  return null;
}

function hintFromRequest(request: Request): RegionHint | null {
  const geo = getRequestGeo(request);
  return normalizeHint(geo ? hintForGeo(geo) : null);
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function distanceKm(a: RegionHint, b: RegionHint): number {
  if (a === b) return 0;
  const from = REGION_CENTERS[a];
  const to = REGION_CENTERS[b];
  const dLat = toRadians(to.lat - from.lat);
  const dLon = toRadians(to.lon - from.lon);
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Picks a best-effort middle region for all players. The minimax score keeps a
 * transcontinental pair from accidentally being placed next to only one side.
 */
export function chooseRegionalHint(
  hints: Array<RegionHint | null | undefined>,
  fallback: RegionHint | null = null
): RegionHint | null {
  const valid = hints
    .map((hint) => normalizeHint(hint ?? null))
    .filter((hint): hint is RegionHint => hint !== null);
  if (valid.length === 0) return fallback;
  if (valid.every((hint) => hint === valid[0])) return valid[0];

  let best: RegionHint = valid[0];
  let bestScore = Number.POSITIVE_INFINITY;
  for (const candidate of REGION_HINTS) {
    const distances = valid.map((hint) => distanceKm(candidate, hint));
    const max = Math.max(...distances);
    const avg = distances.reduce((sum, d) => sum + d, 0) / distances.length;
    const score = max * 1000 + avg;
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

export const roomPlayerRegionKey = (roomId: string, userId: string): string =>
  `room:region:${roomId}:${userId}`;

export const roomLocationHintKey = (roomId: string): string =>
  `room:location:${roomId}`;

export const matchmakingRegionKey = (userId: string): string =>
  `mm:region:${userId}`;

export async function rememberPlayerRegion(
  store: WorkerKeyValueStore,
  roomId: string,
  userId: string,
  request: Request
): Promise<RegionHint | null> {
  const hint = hintFromRequest(request);
  if (hint) {
    await store.set(roomPlayerRegionKey(roomId, userId), hint, 7200).catch(() => {});
  }
  return hint;
}

export async function rememberMatchmakingRegion(
  store: WorkerKeyValueStore,
  userId: string,
  request: Request
): Promise<RegionHint | null> {
  const hint = hintFromRequest(request);
  if (hint) {
    await store.set(matchmakingRegionKey(userId), hint, 45).catch(() => {});
  }
  return hint;
}

async function readHint(
  store: WorkerKeyValueStore,
  key: string
): Promise<RegionHint | null> {
  const raw = await store.get(key).catch(() => null);
  return normalizeHint(raw);
}

export async function prepareRoomLocationHint(
  store: WorkerKeyValueStore,
  roomId: string,
  userIds: string[],
  request: Request
): Promise<RegionHint | null> {
  const playerHints = await Promise.all(
    userIds.map((userId) => readHint(store, roomPlayerRegionKey(roomId, userId)))
  );
  const chosen = chooseRegionalHint(playerHints, hintFromRequest(request));
  if (chosen) {
    await store.set(roomLocationHintKey(roomId), chosen, 7200).catch(() => {});
  }
  return chosen;
}

export async function prepareMatchmakingRoomLocationHint(
  store: WorkerKeyValueStore,
  roomId: string,
  userIds: string[],
  request: Request
): Promise<RegionHint | null> {
  const playerHints = await Promise.all(
    userIds.map((userId) => readHint(store, matchmakingRegionKey(userId)))
  );
  const chosen = chooseRegionalHint(playerHints, hintFromRequest(request));
  if (chosen) {
    await store.set(roomLocationHintKey(roomId), chosen, 7200).catch(() => {});
  }
  return chosen;
}

export async function readRoomLocationHint(
  store: WorkerKeyValueStore,
  roomId: string,
  request: Request
): Promise<RegionHint | null> {
  const stored = await readHint(store, roomLocationHintKey(roomId));
  return stored ?? hintFromRequest(request);
}
