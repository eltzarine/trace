/* Modèle du parcours : une suite de tronçons, chacun collé aux chemins ou tracé librement. */
import { ELEVATION_STEP_M } from './config';
import { climb, fillGaps, smooth } from './elevation';
import { cumulative, haversine, type LatLng, lineLength, resample } from './geo';

export type SegKind = 'snap' | 'free';
export type SegStatus = 'pending' | 'ok' | 'fallback';

export interface Segment {
  id: number;
  kind: SegKind;
  status: SegStatus;
  geometry: LatLng[];
  /** Altitudes des points rééchantillonnés tous les ELEVATION_STEP_M (m), ou null en attente. */
  elev: (number | null)[] | null;
}

export interface Stats { distance: number; up: number | null; down: number | null; elevationReady: boolean }

let nextId = 1;
export function newSegment(kind: SegKind, geometry: LatLng[], status: SegStatus = 'ok'): Segment {
  return { id: nextId++, kind, status, geometry, elev: null };
}

export class Route {
  segments: Segment[] = [];

  get empty() { return this.segments.length === 0; }

  /** Tout le parcours en une ligne. */
  geometry(): LatLng[] {
    const out: LatLng[] = [];
    for (const s of this.segments) {
      for (const p of s.geometry) {
        const last = out[out.length - 1];
        if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
      }
    }
    return out;
  }

  start(): LatLng | null { return this.segments[0]?.geometry[0] ?? null; }
  end(): LatLng | null {
    const s = this.segments[this.segments.length - 1];
    return s ? s.geometry[s.geometry.length - 1] : null;
  }

  add(seg: Segment) { this.segments.push(seg); return seg; }
  undo(): Segment | undefined { return this.segments.pop(); }
  clear() { this.segments = []; }
  find(id: number) { return this.segments.find((s) => s.id === id); }

  /** Inverse le sens du parcours. */
  reverse() {
    this.segments = this.segments.reverse().map((s) => ({
      ...s,
      geometry: s.geometry.slice().reverse(),
      elev: s.elev ? s.elev.slice().reverse() : null,
    }));
  }

  /** Le parcours revient-il déjà au départ (à moins de 15 m) ? */
  isLoop(): boolean {
    const a = this.start(), b = this.end();
    return !!a && !!b && this.segments.length > 0 && lineLength(this.geometry()) > 30 && haversine(a, b) < 15;
  }

  /** Profil altimétrique complet : distance cumulée et altitude, ou null si incomplet. */
  profile(): { d: number[]; z: number[]; pts: LatLng[] } | null {
    const pts: LatLng[] = [];
    const z: (number | null)[] = [];
    for (const s of this.segments) {
      if (!s.elev) return null;
      const r = resample(s.geometry, ELEVATION_STEP_M);
      if (r.length !== s.elev.length) return null;
      const skip = pts.length ? 1 : 0; // le premier point d'un tronçon = le dernier du précédent
      pts.push(...r.slice(skip));
      z.push(...s.elev.slice(skip));
    }
    const filled = fillGaps(z);
    if (!filled) return null;
    return { d: cumulative(pts), z: smooth(filled, 3), pts };
  }

  stats(): Stats {
    const distance = lineLength(this.geometry());
    const p = this.empty ? null : this.profile();
    if (!p) return { distance, up: this.empty ? 0 : null, down: this.empty ? 0 : null, elevationReady: this.empty };
    const { up, down } = climb(p.z);
    return { distance, up, down, elevationReady: true };
  }

  toJSON() { return this.segments.map(({ kind, status, geometry, elev }) => ({ kind, status, geometry, elev })); }

  static fromJSON(data: unknown): Route {
    const r = new Route();
    if (!Array.isArray(data)) return r;
    for (const s of data) {
      if (!s || !Array.isArray(s.geometry) || s.geometry.length < 2) continue;
      const geom = (s.geometry as unknown[]).filter(
        (p): p is LatLng => Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(v)),
      );
      if (geom.length < 2) continue;
      const seg = newSegment(s.kind === 'free' ? 'free' : 'snap', geom, s.status === 'fallback' ? 'fallback' : 'ok');
      seg.elev = Array.isArray(s.elev) ? s.elev.map((v: unknown) => (typeof v === 'number' ? v : null)) : null;
      r.add(seg);
    }
    return r;
  }
}
