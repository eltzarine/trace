/* Test de nuit sur les VRAIS services (lancé par GitHub chaque nuit et à la demande).
   Prévient si une API change ou tombe. Requêtes espacées pour respecter les règles d'usage. */
const UA = { 'User-Agent': 'eltzarine-trace-smoke/1.0 (+https://github.com/eltzarine/trace)' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const A = [49.1606, 1.333]; // Gaillon, place
const B = [49.1720, 1.3400];
let failed = 0;

async function check(name, fn) {
  try { const msg = await fn(); console.log(`✅ ${name} — ${msg}`); }
  catch (e) { failed++; console.log(`❌ ${name} — ${e.message}`); }
  await wait(1500);
}
const json = async (url) => {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 120)}`);
  return r.json();
};

await check('Tuile Plan IGN', async () => {
  const r = await fetch('https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX=14&TILEROW=5733&TILECOL=8252&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&FORMAT=image/png', { headers: UA });
  if (!r.ok || !String(r.headers.get('content-type')).startsWith('image/')) throw new Error(`HTTP ${r.status} ${r.headers.get('content-type')}`);
  return `${(await r.arrayBuffer()).byteLength} octets`;
});
await check('Valhalla route (piéton)', async () => {
  const body = { locations: [{ lat: A[0], lon: A[1] }, { lat: B[0], lon: B[1] }], costing: 'pedestrian', directions_type: 'none' };
  const r = await json(`https://valhalla1.openstreetmap.de/route?json=${encodeURIComponent(JSON.stringify(body))}`);
  if (!r.trip?.legs?.[0]?.shape) throw new Error('pas de tracé');
  return `${r.trip.summary.length} km`;
});
await check('Valhalla trace_route (map matching)', async () => {
  const shape = Array.from({ length: 8 }, (_, i) => ({ lat: A[0] + ((B[0] - A[0]) * i) / 7, lon: A[1] + ((B[1] - A[1]) * i) / 7 }));
  const body = { shape, shape_match: 'map_snap', costing: 'pedestrian', directions_type: 'none', trace_options: { search_radius: 60 } };
  const r = await json(`https://valhalla1.openstreetmap.de/trace_route?json=${encodeURIComponent(JSON.stringify(body))}`);
  if (!r.trip?.legs?.[0]?.shape) throw new Error('pas de tracé');
  return `${r.trip.summary.length} km`;
});
await check('BRouter (randonnée)', async () => {
  const r = await json(`https://brouter.de/brouter?lonlats=${A[1]},${A[0]}|${B[1]},${B[0]}&profile=hiking-mountain&alternativeidx=0&format=geojson`);
  const c = r.features?.[0]?.geometry?.coordinates;
  if (!c?.length) throw new Error('pas de tracé');
  return `${c.length} points, ${r.features[0].properties['track-length']} m`;
});
await check('Altimétrie IGN', async () => {
  const q = new URLSearchParams({ lon: `${A[1]}|${B[1]}`, lat: `${A[0]}|${B[0]}`, resource: 'ign_rge_alti_wld', delimiter: '|', zonly: 'true' });
  const r = await json(`https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?${q}`);
  if (r.elevations?.length !== 2 || r.elevations.some((z) => typeof z !== 'number' || z < -100)) throw new Error(JSON.stringify(r).slice(0, 120));
  return `${r.elevations.join(' m, ')} m`;
});
await check('CORS des services (appel depuis le site)', async () => {
  const origin = 'https://eltzarine.github.io';
  const urls = [
    'https://valhalla1.openstreetmap.de/status',
    `https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=${A[1]}&lat=${A[0]}&resource=ign_rge_alti_wld&zonly=true`,
    `https://brouter.de/brouter?lonlats=${A[1]},${A[0]}|${B[1]},${B[0]}&profile=hiking-mountain&format=geojson`,
  ];
  const bad = [];
  for (const u of urls) {
    const r = await fetch(u, { headers: { ...UA, Origin: origin } });
    const h = r.headers.get('access-control-allow-origin');
    if (h !== '*' && h !== origin) bad.push(new URL(u).host);
    await wait(1200);
  }
  if (bad.length) throw new Error('CORS absent : ' + bad.join(', '));
  return 'ok';
});

if (failed) { console.log(`\n${failed} service(s) en échec`); process.exit(1); }
console.log('\nTous les services répondent.');
