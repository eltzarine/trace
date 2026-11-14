/* Calculs géographiques purs (sans réseau), testés unitairement. */

export type LatLng = [number, number]; // [lat, lon]

const R = 6371008.8; // rayon moyen de la Terre (m)
const rad = (d: number) => (d * Math.PI) / 180;

/** Distance en mètres entre deux points (formule de haversine). */
export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Longueur d'une ligne en mètres. */
export function lineLength(pts: LatLng[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += haversine(pts[i - 1], pts[i]);
  return d;
}

/** Distances cumulées (m) pour chaque sommet. */
export function cumulative(pts: LatLng[]): number[] {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + haversine(pts[i - 1], pts[i]));
  return out;
}

/** Rééchantillonne une ligne avec un point tous les `step` mètres (premier et dernier inclus). */
export function resample(pts: LatLng[], step: number): LatLng[] {
  if (pts.length < 2) return pts.slice();
  const cum = cumulative(pts);
  const total = cum[cum.length - 1];
  if (total === 0) return [pts[0]];
  const n = Math.max(1, Math.ceil(total / step));
  const out: LatLng[] = [];
  let j = 1;
  for (let k = 0; k <= n; k++) {
    const t = Math.min(total, (k * total) / n);
    while (j < cum.length - 1 && cum[j] < t) j++;
    const seg = cum[j] - cum[j - 1];
    const f = seg === 0 ? 0 : (t - cum[j - 1]) / seg;
    const a = pts[j - 1];
    const b = pts[j];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

/** Distance (m) d'un point P au segment AB, en projection locale plane. */
function pointSegDist(p: LatLng, a: LatLng, b: LatLng): number {
  const k = Math.cos(rad(p[0]));
  const ax = a[1] * k, ay = a[0], bx = b[1] * k, by = b[0], px = p[1] * k, py = p[0];
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * dx, qy = ay + t * dy;
  return Math.hypot(px - qx, py - qy) * (Math.PI / 180) * R;
}

/** Simplification de Douglas-Peucker, tolérance en mètres. */
export function simplify(pts: LatLng[], tol: number): LatLng[] {
  if (pts.length <= 2) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let max = 0, idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = pointSegDist(pts[i], pts[s], pts[e]);
      if (d > max) { max = d; idx = i; }
    }
    if (idx >= 0 && max > tol) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Point situé à `d` mètres du début de la ligne. */
export function pointAt(pts: LatLng[], d: number): LatLng {
  if (!pts.length) return [0, 0];
  const cum = cumulative(pts);
  if (d <= 0) return pts[0];
  for (let i = 1; i < pts.length; i++) {
    if (cum[i] >= d) {
      const seg = cum[i] - cum[i - 1];
      const f = seg === 0 ? 0 : (d - cum[i - 1]) / seg;
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
    }
  }
  return pts[pts.length - 1];
}

/** Retire les points consécutifs identiques. */
export function dedupe(pts: LatLng[]): LatLng[] {
  return pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
}
