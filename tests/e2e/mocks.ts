/* Faux services (cartes, Valhalla, BRouter, IGN) : les tests ne touchent jamais les vrais serveurs. */
import type { Page, Route as PwRoute } from '@playwright/test';
import { decode, encode } from '../../src/polyline';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

export interface MockOptions { valhalla?: 'ok' | 'down'; brouter?: 'ok' | 'down'; ign?: 'ok' | 'down' }
export interface Calls { valhalla: { action: string; at: number }[]; brouter: number; ign: number }

/** Altitude simulée : monte de 1 m tous les ~11 m vers le nord. */
export const fakeZ = (lat: number) => Math.round((lat - 49.15) * 10000 * 10) / 10;

export async function mockServices(page: Page, opts: MockOptions = {}): Promise<Calls> {
  const calls: Calls = { valhalla: [], brouter: 0, ign: 0 };
  const cors = { 'Access-Control-Allow-Origin': '*' };
  await page.route(/data\.geopf\.fr\/wmts|tile\.openstreetmap\.org/, (r) => r.fulfill({ body: PNG, contentType: 'image/png', headers: cors }));
  await page.route(/valhalla1\.openstreetmap\.de/, (r: PwRoute) => {
    const url = new URL(r.request().url());
    const action = url.pathname.slice(1);
    calls.valhalla.push({ action, at: Date.now() });
    if (opts.valhalla === 'down') return r.fulfill({ status: 503, body: 'indisponible', headers: cors });
    const body = JSON.parse(url.searchParams.get('json')!);
    const pts: [number, number][] = body.encoded_polyline
      ? decode(body.encoded_polyline)
      : body.locations.map((l: { lat: number; lon: number }) => [l.lat, l.lon]);
    // « collé au chemin » : on décale légèrement chaque point, comme un chemin réel proche du trait
    const snapped = pts.map(([la, lo], i) => [la + (i % 2 ? 0.00003 : -0.00003), lo] as [number, number]);
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ trip: { legs: [{ shape: encode(snapped) }] } }) });
  });
  await page.route(/brouter\.de\/brouter/, (r) => {
    calls.brouter++;
    if (opts.brouter === 'down') return r.fulfill({ status: 500, body: 'erreur', headers: cors });
    const lonlats = new URL(r.request().url()).searchParams.get('lonlats')!;
    const coordinates = lonlats.split('|').map((s) => s.split(',').map(Number));
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ features: [{ geometry: { coordinates } }] }) });
  });
  await page.route(/data\.geopf\.fr\/altimetrie/, (r) => {
    calls.ign++;
    if (opts.ign === 'down') return r.fulfill({ status: 500, body: 'erreur', headers: cors });
    const lat = new URL(r.request().url()).searchParams.get('lat') || '';
    const elevations = lat.split('|').map((v) => fakeZ(Number(v)));
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ elevations }) });
  });
  return calls;
}

/** Dessine un trait à la souris sur la carte (du bas vers le haut = vers le nord). */
export async function drawStroke(page: Page, from: [number, number], to: [number, number], steps = 25) {
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await page.mouse.move(from[0] + (to[0] - from[0]) * t + Math.sin(t * 6) * 6, from[1] + (to[1] - from[1]) * t);
  }
  await page.mouse.up();
}
