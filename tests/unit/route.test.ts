import { describe, expect, it } from 'vitest';
import { ELEVATION_STEP_M } from '../../src/config';
import { type LatLng, lineLength, resample } from '../../src/geo';
import { fileName, parseGpx, toGpx } from '../../src/gpx';
import { newSegment, Route } from '../../src/route';

const a: LatLng[] = [[49, 1], [49.005, 1]];
const b: LatLng[] = [[49.005, 1], [49.005, 1.005]];

function withElev(geom: LatLng[], f: (i: number, n: number) => number) {
  const s = newSegment('snap', geom);
  const n = resample(geom, ELEVATION_STEP_M).length;
  s.elev = Array.from({ length: n }, (_, i) => f(i, n));
  return s;
}

describe('parcours', () => {
  it('distance = somme des tronçons, sans doubler les raccords', () => {
    const r = new Route();
    r.add(newSegment('snap', a));
    r.add(newSegment('snap', b));
    expect(r.geometry()).toHaveLength(3);
    expect(r.stats().distance).toBeCloseTo(lineLength(a) + lineLength(b), 3);
  });

  it('annuler retire le dernier tronçon', () => {
    const r = new Route();
    r.add(newSegment('snap', a));
    r.add(newSegment('snap', b));
    r.undo();
    expect(r.end()).toEqual(a[1]);
  });

  it('dénivelé en attente tant que l’altitude n’est pas arrivée', () => {
    const r = new Route();
    r.add(newSegment('snap', a));
    expect(r.stats().up).toBeNull();
  });

  it('dénivelé sur deux tronçons : montée puis descente', () => {
    const r = new Route();
    r.add(withElev(a, (i, n) => (100 * i) / (n - 1)));
    r.add(withElev(b, (i, n) => 100 - (60 * i) / (n - 1)));
    const st = r.stats();
    expect(st.up).toBeGreaterThan(90);
    expect(st.up).toBeLessThanOrEqual(100);
    expect(st.down).toBeGreaterThan(50);
    expect(st.down).toBeLessThanOrEqual(60);
  });

  it('inverser échange D+ et D−', () => {
    const r = new Route();
    r.add(withElev(a, (i, n) => (100 * i) / (n - 1)));
    const before = r.stats();
    r.reverse();
    const after = r.stats();
    expect(r.start()).toEqual(a[1]);
    expect(after.up).toBeCloseTo(before.down!, 0);
    expect(after.down).toBeCloseTo(before.up!, 0);
  });

  it('boucle détectée quand on revient au départ', () => {
    const r = new Route();
    r.add(newSegment('snap', a));
    r.add(newSegment('snap', b));
    expect(r.isLoop()).toBe(false);
    r.add(newSegment('snap', [[49.005, 1.005], [49, 1.00005]]));
    expect(r.isLoop()).toBe(true);
  });

  it('sauvegarde et relecture (données abîmées ignorées)', () => {
    const r = new Route();
    r.add(withElev(a, () => 50));
    const json = JSON.parse(JSON.stringify(r.toJSON()));
    json.push({ geometry: [[1]] }, null, { geometry: [['x', 2], [3, 4]] });
    const back = Route.fromJSON(json);
    expect(back.segments).toHaveLength(1);
    expect(back.stats().distance).toBeCloseTo(r.stats().distance, 6);
    expect(Route.fromJSON('n’importe quoi').empty).toBe(true);
  });
});

describe('GPX', () => {
  it('export puis relecture identiques, avec altitude', () => {
    const pts: LatLng[] = [[49.1606, 1.333], [49.161, 1.334]];
    const xml = toGpx('Boucle <Gaillon> & co', pts, [42.25, null]);
    const back = parseGpx(xml);
    expect(back.name).toBe('Boucle <Gaillon> & co');
    expect(back.pts).toEqual(pts);
    expect(back.ele).toEqual([42.3, null]);
  });
  it('nom de fichier propre', () => {
    expect(fileName('Côte de Gaillon · 5,2 km')).toBe('Cote-de-Gaillon-52-km.gpx');
    expect(fileName('***')).toBe('parcours.gpx');
  });
});
