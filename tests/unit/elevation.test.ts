import { afterEach, describe, expect, it, vi } from 'vitest';
import { climb, fetchElevations, fillGaps, smooth } from '../../src/elevation';
import type { LatLng } from '../../src/geo';

describe('dénivelé', () => {
  it('terrain plat avec du bruit de ±1 m → 0 m', () => {
    const z = Array.from({ length: 200 }, (_, i) => 100 + (i % 2 ? 1 : -1) * Math.random());
    expect(climb(z)).toEqual({ up: 0, down: 0 });
  });
  it('montée régulière de 100 m → D+ 100 m', () => {
    const z = Array.from({ length: 101 }, (_, i) => 50 + i);
    const r = climb(z);
    expect(r.up).toBeCloseTo(99, 0); // dernier palier < seuil non compté
    expect(r.up).toBeGreaterThanOrEqual(97);
    expect(r.down).toBe(0);
  });
  it('aller-retour sur une côte → D+ ≈ D−', () => {
    const z = [...Array.from({ length: 51 }, (_, i) => i * 2), ...Array.from({ length: 50 }, (_, i) => 98 - i * 2)];
    const r = climb(z);
    expect(r.up).toBeCloseTo(r.down, 0);
    expect(r.up).toBeGreaterThan(95);
  });
  it('lissage : garde la longueur et atténue un pic isolé', () => {
    const s = smooth([10, 10, 40, 10, 10], 3);
    expect(s).toHaveLength(5);
    expect(s[2]).toBe(20);
  });
});

describe('trous dans les altitudes', () => {
  it('interpolation linéaire et bords', () => {
    expect(fillGaps([null, 10, null, 30, null])).toEqual([10, 10, 20, 30, 30]);
  });
  it('aucune donnée → null', () => {
    expect(fillGaps([null, null])).toBeNull();
  });
});

describe('API altimétrie IGN (réseau simulé)', () => {
  afterEach(() => vi.unstubAllGlobals());

  const pts: LatLng[] = Array.from({ length: 250 }, (_, i) => [49 + i * 0.0001, 1.33]);

  it('découpe en paquets, garde l’ordre et ignore les valeurs hors couverture', async () => {
    const calls: { lon: string; lat: string; zonly: string; resource: string }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      expect(url.startsWith('https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?')).toBe(true);
      const body = Object.fromEntries(new URL(url).searchParams) as { lon: string; lat: string; zonly: string; resource: string };
      calls.push(body);
      const lats = body.lat.split('|').map(Number);
      const elevations = lats.map((la: number, i: number) => (i === 0 && calls.length === 2 ? -99999 : Math.round((la - 49) * 1e4)));
      return new Response(JSON.stringify({ elevations }), { status: 200 });
    }));
    const z = await fetchElevations(pts, 100);
    expect(calls).toHaveLength(3);
    expect(calls[0].resource).toBe('ign_rge_alti_wld');
    expect(calls[0].zonly).toBe('true');
    expect(z).toHaveLength(250);
    expect(z[0]).toBe(0);
    expect(z[100]).toBeNull(); // -99999 → pas de donnée
    expect(z[249]).toBe(249);
  });

  it('réponse incomplète → erreur', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ elevations: [1, 2] }), { status: 200 })));
    await expect(fetchElevations(pts.slice(0, 5))).rejects.toThrow();
  });

  it('erreur HTTP → erreur', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('trop de requêtes', { status: 429 })));
    await expect(fetchElevations(pts.slice(0, 5))).rejects.toThrow('HTTP 429');
  });
});
