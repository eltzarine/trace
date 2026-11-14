/* Altitude : appel à l'API altimétrie de l'IGN et calcul du dénivelé. */
import { IGN_ALTI_CHUNK, IGN_ALTI_MIN_INTERVAL_MS, IGN_ALTI_RESOURCE, IGN_ALTI_URL, ELEVATION_THRESHOLD_M } from './config';
import type { LatLng } from './geo';
import { fetchJson, Throttle } from './net';

/** Valeur hors couverture renvoyée par l'IGN (mer, hors zone…) : on l'ignore. */
const NO_DATA = -1000;

const throttle = new Throttle(IGN_ALTI_MIN_INTERVAL_MS);

/** Altitudes (m) des points, dans l'ordre ; `null` quand l'IGN n'a pas de donnée. */
export async function fetchElevations(pts: LatLng[], chunk = IGN_ALTI_CHUNK): Promise<(number | null)[]> {
  const out: (number | null)[] = [];
  for (let i = 0; i < pts.length; i += chunk) {
    const part = pts.slice(i, i + chunk);
    /* GET simple (pas de pré-vol CORS) ; ~2 Ko d'URL pour 100 points. */
    const q = new URLSearchParams({
      lon: part.map((p) => p[1].toFixed(6)).join('|'),
      lat: part.map((p) => p[0].toFixed(6)).join('|'),
      resource: IGN_ALTI_RESOURCE,
      delimiter: '|',
      indent: 'false',
      measures: 'false',
      zonly: 'true',
    });
    const res = await throttle.run(() =>
      fetchJson<{ elevations: (number | { z: number })[] }>(`${IGN_ALTI_URL}?${q}`),
    );
    if (!res || !Array.isArray(res.elevations) || res.elevations.length !== part.length) {
      throw new Error('Réponse altimétrie inattendue');
    }
    for (const e of res.elevations) {
      const z = typeof e === 'number' ? e : e?.z;
      out.push(typeof z === 'number' && z > NO_DATA ? z : null);
    }
  }
  return out;
}

/** Comble les trous (null) par interpolation linéaire ; renvoie null si aucune valeur. */
export function fillGaps(z: (number | null)[]): number[] | null {
  const idx = z.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0);
  if (!idx.length) return null;
  const out = new Array<number>(z.length);
  for (let i = 0; i < z.length; i++) {
    if (z[i] !== null) { out[i] = z[i] as number; continue; }
    const prev = [...idx].reverse().find((k) => k < i);
    const next = idx.find((k) => k > i);
    if (prev === undefined) out[i] = z[next!] as number;
    else if (next === undefined) out[i] = z[prev] as number;
    else out[i] = (z[prev] as number) + (((z[next] as number) - (z[prev] as number)) * (i - prev)) / (next - prev);
  }
  return out;
}

/**
 * Dénivelés positif et négatif avec hystérésis : une montée (ou descente) ne compte
 * qu'une fois dépassé le seuil, ce qui élimine le bruit du modèle d'altitude.
 */
export function climb(z: number[], threshold = ELEVATION_THRESHOLD_M): { up: number; down: number } {
  if (z.length < 2) return { up: 0, down: 0 };
  let up = 0, down = 0;
  let ref = z[0];
  for (let i = 1; i < z.length; i++) {
    const d = z[i] - ref;
    if (d >= threshold) { up += d; ref = z[i]; }
    else if (d <= -threshold) { down += -d; ref = z[i]; }
  }
  return { up, down };
}

/** Lissage par moyenne glissante (fenêtre impaire). */
export function smooth(z: number[], window = 3): number[] {
  if (window < 2 || z.length < 3) return z.slice();
  const h = Math.floor(window / 2);
  return z.map((_, i) => {
    let s = 0, n = 0;
    for (let k = Math.max(0, i - h); k <= Math.min(z.length - 1, i + h); k++) { s += z[k]; n++; }
    return s / n;
  });
}
