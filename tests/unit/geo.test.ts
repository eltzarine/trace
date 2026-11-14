import { describe, expect, it } from 'vitest';
import { cumulative, haversine, type LatLng, lineLength, pointAt, resample, simplify } from '../../src/geo';
import { decode, encode } from '../../src/polyline';

describe('distances', () => {
  it('haversine : Paris (Notre-Dame) → Gaillon ≈ 82 km à vol d’oiseau', () => {
    const d = haversine([48.853, 2.3499], [49.1606, 1.333]);
    expect(d / 1000).toBeGreaterThan(80);
    expect(d / 1000).toBeLessThan(83);
  });

  it('un degré de latitude ≈ 111,2 km', () => {
    expect(haversine([49, 1], [50, 1])).toBeCloseTo(111195, -2);
  });

  it('longueur d’une ligne = somme des segments', () => {
    const l: LatLng[] = [[49, 1], [49.001, 1], [49.002, 1]];
    expect(lineLength(l)).toBeCloseTo(2 * haversine(l[0], l[1]), 6);
    expect(cumulative(l).at(-1)).toBeCloseTo(lineLength(l), 6);
  });
});

describe('rééchantillonnage', () => {
  const line: LatLng[] = [[49, 1], [49.01, 1]]; // ≈ 1112 m
  it('un point tous les 20 m, premier et dernier inclus', () => {
    const r = resample(line, 20);
    expect(r[0]).toEqual(line[0]);
    expect(r.at(-1)![0]).toBeCloseTo(49.01, 9);
    expect(r.length).toBe(Math.ceil(lineLength(line) / 20) + 1);
    for (let i = 1; i < r.length; i++) expect(haversine(r[i - 1], r[i])).toBeLessThanOrEqual(20.01);
  });
  it('ligne de longueur nulle → un seul point', () => {
    expect(resample([[49, 1], [49, 1]], 20)).toEqual([[49, 1]]);
  });
  it('pointAt au milieu', () => {
    const p = pointAt(line, lineLength(line) / 2);
    expect(p[0]).toBeCloseTo(49.005, 6);
  });
});

describe('simplification', () => {
  it('garde un angle, retire les points alignés', () => {
    const l: LatLng[] = [[49, 1], [49.001, 1], [49.002, 1], [49.002, 1.002]];
    const s = simplify(l, 2);
    expect(s).toEqual([[49, 1], [49.002, 1], [49.002, 1.002]]);
  });
  it('garde un petit zigzag au-dessus de la tolérance', () => {
    const l: LatLng[] = [[49, 1], [49.0005, 1.0002], [49.001, 1]];
    expect(simplify(l, 5).length).toBe(3);
    expect(simplify(l, 30).length).toBe(2);
  });
});

describe('polyline (Valhalla, précision 6)', () => {
  it('aller-retour', () => {
    const l: LatLng[] = [[49.160612, 1.333021], [49.161, 1.3341], [49.15, 1.32]];
    expect(decode(encode(l))).toEqual(l);
  });
  it('décode l’exemple de référence de Google (précision 5)', () => {
    expect(decode('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5)).toEqual([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
  });
});
