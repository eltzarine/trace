/* Encodage / décodage « polyline » (format Google), précision 6 pour Valhalla. */
import type { LatLng } from './geo';

export function decode(str: string, precision = 6): LatLng[] {
  const f = 10 ** precision;
  const out: LatLng[] = [];
  let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0, result = 0, b: number;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && i <= str.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta; else lon += delta;
    }
    out.push([lat / f, lon / f]);
  }
  return out;
}

export function encode(pts: LatLng[], precision = 6): string {
  const f = 10 ** precision;
  let out = '', pLat = 0, pLon = 0;
  const enc = (v: number) => {
    let s = v < 0 ? ~(v << 1) : v << 1;
    let r = '';
    while (s >= 0x20) { r += String.fromCharCode((0x20 | (s & 0x1f)) + 63); s >>= 5; }
    return r + String.fromCharCode(s + 63);
  };
  for (const [la, lo] of pts) {
    const lat = Math.round(la * f), lon = Math.round(lo * f);
    out += enc(lat - pLat) + enc(lon - pLon);
    pLat = lat; pLon = lon;
  }
  return out;
}
