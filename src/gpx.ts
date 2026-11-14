/* Export GPX (à importer dans Garmin Connect pour suivre le parcours sur la montre). */
import type { LatLng } from './geo';

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);

export function toGpx(name: string, pts: LatLng[], ele?: (number | null)[]): string {
  const trkpts = pts
    .map((p, i) => {
      const z = ele?.[i];
      return `      <trkpt lat="${p[0].toFixed(7)}" lon="${p[1].toFixed(7)}">${typeof z === 'number' ? `<ele>${z.toFixed(1)}</ele>` : ''}</trkpt>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Trace" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${esc(name)}</name></metadata>
  <trk>
    <name>${esc(name)}</name>
    <type>running</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
}

/** Relit un GPX (utile aux tests et à l'import). */
export function parseGpx(xml: string): { name: string; pts: LatLng[]; ele: (number | null)[] } {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('GPX invalide');
  const name = doc.querySelector('trk > name, metadata > name')?.textContent ?? '';
  const nodes = Array.from(doc.getElementsByTagName('trkpt'));
  const pts = nodes.map((n) => [Number(n.getAttribute('lat')), Number(n.getAttribute('lon'))] as LatLng);
  const ele = nodes.map((n) => {
    const t = n.getElementsByTagName('ele')[0]?.textContent;
    return t ? Number(t) : null;
  });
  return { name, pts, ele };
}

export function fileName(name: string): string {
  const base = name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9-_ ]/g, '').trim().replace(/\s+/g, '-');
  return (base || 'parcours') + '.gpx';
}
