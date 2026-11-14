/* « Magnétisme » : colle un tracé aux routes et sentiers.
   Moteur principal Valhalla (serveur public FOSSGIS), secours BRouter. */
import { BROUTER_MIN_INTERVAL_MS, BROUTER_PROFILE, BROUTER_URL, VALHALLA_MIN_INTERVAL_MS, VALHALLA_URL } from './config';
import { dedupe, haversine, type LatLng, simplify } from './geo';
import { fetchJson, Throttle } from './net';
import { decode, encode } from './polyline';

export type Engine = 'valhalla' | 'brouter';
export interface Snapped { geometry: LatLng[]; engine: Engine }

const valhallaQueue = new Throttle(VALHALLA_MIN_INTERVAL_MS);
const brouterQueue = new Throttle(BROUTER_MIN_INTERVAL_MS);

interface ValhallaTrip { trip: { legs: { shape: string }[] } }

function valhallaGeometry(res: ValhallaTrip): LatLng[] {
  const legs = res?.trip?.legs;
  if (!Array.isArray(legs) || !legs.length) throw new Error('Réponse Valhalla vide');
  return dedupe(legs.flatMap((l) => decode(l.shape, 6)));
}

/** Requête GET (pas de pré-vol CORS) : /route?json=… */
function valhallaGet(action: 'route' | 'trace_route', body: object): Promise<ValhallaTrip> {
  const url = `${VALHALLA_URL}/${action}?json=${encodeURIComponent(JSON.stringify(body))}`;
  return valhallaQueue.run(() => fetchJson<ValhallaTrip>(url));
}

/** Chemin le plus court à pied entre des points (mode « points »). */
export async function valhallaRoute(pts: LatLng[]): Promise<LatLng[]> {
  const res = await valhallaGet('route', {
    locations: pts.map(([lat, lon]) => ({ lat, lon })),
    costing: 'pedestrian',
    directions_type: 'none',
  });
  return valhallaGeometry(res);
}

/** Colle un trait dessiné au doigt au réseau de chemins (map matching). */
export async function valhallaTrace(pts: LatLng[], searchRadius: number): Promise<LatLng[]> {
  const res = await valhallaGet('trace_route', {
    encoded_polyline: encode(pts, 6),
    shape_match: 'map_snap',
    costing: 'pedestrian',
    directions_type: 'none',
    trace_options: { search_radius: Math.round(searchRadius), gps_accuracy: Math.round(searchRadius / 2) },
  });
  return valhallaGeometry(res);
}

/** Secours : BRouter, profil randonnée. Points de passage obligatoires. */
export async function brouterRoute(pts: LatLng[]): Promise<LatLng[]> {
  const lonlats = pts.map(([lat, lon]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join('|');
  const url = `${BROUTER_URL}?lonlats=${lonlats}&profile=${BROUTER_PROFILE}&alternativeidx=0&format=geojson`;
  const res = await brouterQueue.run(() =>
    fetchJson<{ features: { geometry: { coordinates: number[][] } }[] }>(url),
  );
  const coords = res?.features?.[0]?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) throw new Error('Réponse BRouter vide');
  return dedupe(coords.map((c) => [c[1], c[0]] as LatLng));
}

/** Réduit un trait à des points de passage espacés d'environ `spacing` mètres. */
export function waypointsFromStroke(stroke: LatLng[], spacing: number, max = 25): LatLng[] {
  const out: LatLng[] = [stroke[0]];
  let acc = 0;
  for (let i = 1; i < stroke.length; i++) {
    acc += haversine(stroke[i - 1], stroke[i]);
    if (acc >= spacing) { out.push(stroke[i]); acc = 0; }
  }
  const last = stroke[stroke.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  if (out.length <= max) return out;
  const step = (out.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, k) => out[Math.round(k * step)]);
}

/**
 * Trait au doigt → chemin réel. Essaie Valhalla (map matching), puis Valhalla en
 * points de passage, puis BRouter. Lève une erreur si tout échoue.
 */
export async function snapStroke(stroke: LatLng[], searchRadius: number, deps = { valhallaTrace, valhallaRoute, brouterRoute }): Promise<Snapped> {
  const clean = simplify(dedupe(stroke), Math.max(3, searchRadius / 4));
  if (clean.length < 2) throw new Error('Trait trop court');
  try {
    return { geometry: await deps.valhallaTrace(clean, searchRadius), engine: 'valhalla' };
  } catch { /* on essaie autrement */ }
  const wps = waypointsFromStroke(clean, Math.max(60, searchRadius * 3));
  try {
    return { geometry: await deps.valhallaRoute(wps), engine: 'valhalla' };
  } catch { /* secours */ }
  return { geometry: await deps.brouterRoute(wps), engine: 'brouter' };
}

/** Points tapés → chemin réel (Valhalla puis BRouter). */
export async function snapPoints(pts: LatLng[], deps = { valhallaRoute, brouterRoute }): Promise<Snapped> {
  try {
    return { geometry: await deps.valhallaRoute(pts), engine: 'valhalla' };
  } catch {
    return { geometry: await deps.brouterRoute(pts), engine: 'brouter' };
  }
}
