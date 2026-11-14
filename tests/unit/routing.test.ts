import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LatLng } from '../../src/geo';
import { Throttle } from '../../src/net';
import { decode, encode } from '../../src/polyline';
import { brouterRoute, snapPoints, snapStroke, valhallaRoute, valhallaTrace, waypointsFromStroke } from '../../src/routing';

const stroke: LatLng[] = Array.from({ length: 40 }, (_, i) => [49.16 + i * 0.0002, 1.333 + Math.sin(i / 5) * 0.0005]);
const snapped: LatLng[] = [[49.16, 1.333], [49.163, 1.334], [49.168, 1.3335]];

afterEach(() => vi.unstubAllGlobals());

describe('Valhalla (réseau simulé)', () => {
  it('trace_route : requête GET sans pré-vol, profil piéton, map_snap, rayon de recherche', async () => {
    let seen = '';
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      seen = url;
      return new Response(JSON.stringify({ trip: { legs: [{ shape: encode(snapped) }] } }), { status: 200 });
    }));
    const g = await valhallaTrace(stroke, 40);
    expect(g).toEqual(snapped);
    expect(seen.startsWith('https://valhalla1.openstreetmap.de/trace_route?json=')).toBe(true);
    const body = JSON.parse(decodeURIComponent(seen.split('json=')[1]));
    expect(body.costing).toBe('pedestrian');
    expect(body.shape_match).toBe('map_snap');
    expect(body.trace_options.search_radius).toBe(40);
    expect(decode(body.encoded_polyline)).toEqual(stroke.map(([a, b]) => [Number(a.toFixed(6)), Number(b.toFixed(6))]));
  });

  it('route : plusieurs étapes concaténées sans doublon', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      trip: { legs: [{ shape: encode([[49, 1], [49.001, 1]]) }, { shape: encode([[49.001, 1], [49.002, 1]]) }] },
    }), { status: 200 })));
    expect(await valhallaRoute([[49, 1], [49.001, 1], [49.002, 1]])).toEqual([[49, 1], [49.001, 1], [49.002, 1]]);
  });

  it('erreur « pas de chemin » (400) → erreur', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error_code":442,"error":"No path could be found for input"}', { status: 400 })));
    await expect(valhallaRoute([[49, 1], [49.1, 1]])).rejects.toThrow('HTTP 400');
  });
});

describe('BRouter (réseau simulé)', () => {
  it('GeoJSON [lon, lat, alt] → [lat, lon]', async () => {
    let seen = '';
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      seen = url;
      return new Response(JSON.stringify({ features: [{ geometry: { coordinates: [[1.333, 49.16, 40], [1.334, 49.161, 42]] } }] }), { status: 200 });
    }));
    expect(await brouterRoute([[49.16, 1.333], [49.161, 1.334]])).toEqual([[49.16, 1.333], [49.161, 1.334]]);
    expect(seen).toContain('lonlats=1.333000,49.160000|1.334000,49.161000');
    expect(seen).toContain('profile=hiking-mountain');
  });
});

describe('enchaînement des secours', () => {
  const ok = (g: LatLng[]) => vi.fn(async () => g);
  const ko = () => vi.fn(async () => { throw new Error('panne'); });

  it('Valhalla map matching d’abord', async () => {
    const deps = { valhallaTrace: ok(snapped), valhallaRoute: ko(), brouterRoute: ko() };
    expect(await snapStroke(stroke, 30, deps)).toEqual({ geometry: snapped, engine: 'valhalla' });
    expect(deps.valhallaRoute).not.toHaveBeenCalled();
  });
  it('puis Valhalla en points de passage', async () => {
    const deps = { valhallaTrace: ko(), valhallaRoute: ok(snapped), brouterRoute: ko() };
    expect((await snapStroke(stroke, 30, deps)).engine).toBe('valhalla');
    expect(deps.brouterRoute).not.toHaveBeenCalled();
  });
  it('puis BRouter', async () => {
    const deps = { valhallaTrace: ko(), valhallaRoute: ko(), brouterRoute: ok(snapped) };
    expect(await snapStroke(stroke, 30, deps)).toEqual({ geometry: snapped, engine: 'brouter' });
  });
  it('tout en panne → erreur (l’appli trace alors en ligne droite)', async () => {
    await expect(snapStroke(stroke, 30, { valhallaTrace: ko(), valhallaRoute: ko(), brouterRoute: ko() })).rejects.toThrow();
  });
  it('mode points : BRouter si Valhalla échoue', async () => {
    expect((await snapPoints([[49, 1], [49.01, 1]], { valhallaRoute: ko(), brouterRoute: ok(snapped) })).engine).toBe('brouter');
  });
});

describe('points de passage', () => {
  it('espacés, premier et dernier gardés, 25 au maximum', () => {
    const long: LatLng[] = Array.from({ length: 500 }, (_, i) => [49 + i * 0.0002, 1]);
    const w = waypointsFromStroke(long, 50);
    expect(w[0]).toEqual(long[0]);
    expect(w.at(-1)).toEqual(long.at(-1));
    expect(w.length).toBeLessThanOrEqual(25);
  });
});

describe('limite de débit', () => {
  it('au plus une requête par intervalle, dans l’ordre', async () => {
    vi.useFakeTimers();
    const t = new Throttle(1000);
    const stamps: number[] = [];
    const run = (n: number) => t.run(async () => { stamps.push(Date.now()); return n; });
    const p = Promise.all([run(1), run(2), run(3)]);
    await vi.advanceTimersByTimeAsync(2500);
    expect(await p).toEqual([1, 2, 3]);
    expect(stamps[1] - stamps[0]).toBeGreaterThanOrEqual(1000);
    expect(stamps[2] - stamps[1]).toBeGreaterThanOrEqual(1000);
    vi.useRealTimers();
  });
});
