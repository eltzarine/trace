import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import { BASE_LAYERS, DEFAULT_CENTER, DEFAULT_ZOOM, ELEVATION_STEP_M } from './config';
import { fetchElevations } from './elevation';
import { km, meters } from './format';
import { dedupe, haversine, type LatLng, lineLength, resample, simplify } from './geo';
import { fileName, toGpx } from './gpx';
import { drawProfile } from './profile';
import { Iab, Pwa } from './pwa';
import { newSegment, Route, type Segment } from './route';
import { snapPoints, snapStroke } from './routing';
import { store } from './storage';

type Mode = 'pan' | 'draw' | 'points';
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;

/* ---------- État ---------- */
const route = Route.fromJSON(store.current());
const settings = store.settings();
let mode: Mode = 'draw';
let magnet = true;
let pendingJobs = 0;
let elevFailed = false;
let chain: Promise<void> = Promise.resolve();

/* ---------- Carte ---------- */
const map = L.map('map', {
  center: settings.center ?? DEFAULT_CENTER,
  zoom: settings.zoom ?? DEFAULT_ZOOM,
  zoomControl: false,
  attributionControl: true,
  tap: false,
} as L.MapOptions);
map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');

let baseLayer: L.TileLayer | null = null;
function setLayer(id: string) {
  const def = BASE_LAYERS.find((b) => b.id === id) ?? BASE_LAYERS[0];
  if (baseLayer) map.removeLayer(baseLayer);
  baseLayer = L.tileLayer(def.url, {
    maxZoom: def.maxZoom, maxNativeZoom: def.maxNativeZoom, attribution: def.attribution, crossOrigin: true,
  }).addTo(map);
  settings.layer = def.id;
  store.saveSettings(settings);
  document.querySelectorAll<HTMLButtonElement>('#layers button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.id === def.id)));
}

const routeLayer = L.layerGroup().addTo(map);
const strokeLine = L.polyline([], { color: '#e4572e', weight: 4, opacity: 0.6, dashArray: '6 6', interactive: false }).addTo(map);
let hoverMarker: L.CircleMarker | null = null;
let meMarker: L.CircleMarker | null = null;

/* ---------- Affichage ---------- */
function render() {
  routeLayer.clearLayers();
  for (const s of route.segments) {
    if (s.geometry.length < 2 || lineLength(s.geometry) === 0) continue;
    const pending = s.status === 'pending';
    L.polyline(s.geometry, {
      color: s.kind === 'free' || s.status === 'fallback' ? '#7a5af5' : '#e4572e',
      weight: 5,
      opacity: pending ? 0.55 : 0.95,
      dashArray: pending || s.kind === 'free' ? '8 8' : undefined,
      className: pending ? 'route-pending' : '',
      interactive: false,
    }).addTo(routeLayer);
  }
  const a = route.start(), b = route.end();
  if (a) L.circleMarker(a, { radius: 8, color: '#fff', weight: 3, fillColor: '#2f9c6b', fillOpacity: 1, interactive: false }).addTo(routeLayer);
  if (b && !route.isLoop() && lineLength(route.geometry()) > 0) {
    L.circleMarker(b, { radius: 7, color: '#fff', weight: 3, fillColor: '#c4392f', fillOpacity: 1, interactive: false }).addTo(routeLayer);
  }
  renderStats();
  store.saveCurrent(route.toJSON());
}

function renderStats() {
  const st = route.stats();
  $('#sDist').textContent = km(st.distance);
  const waiting = pendingJobs > 0;
  $('#sUp').textContent = st.up === null ? (waiting ? '…' : elevFailed ? '—' : '…') : meters(st.up);
  $('#sDown').textContent = st.down === null ? (waiting ? '…' : elevFailed ? '—' : '…') : meters(st.down);
  $('#busy').hidden = !waiting;
  ($('#undo') as HTMLButtonElement).disabled = route.empty;
  ($('#clear') as HTMLButtonElement).disabled = route.empty;
  ($('#loop') as HTMLButtonElement).disabled = route.segments.length === 0 || route.isLoop() || lineLength(route.geometry()) < 30;
  if (!$('#profile').hidden) renderProfile();
}

function renderProfile() {
  const p = route.profile();
  const host = $('#profileChart');
  if (!p || p.d.length < 2) { host.textContent = route.empty ? 'Trace un parcours pour voir son profil.' : 'Altitude en cours de calcul…'; return; }
  drawProfile(host, p.d, p.z, (i) => {
    if (i === null) { hoverMarker?.remove(); hoverMarker = null; return; }
    const pt = p.pts[i];
    if (!hoverMarker) hoverMarker = L.circleMarker(pt, { radius: 7, color: '#17201b', weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(map);
    else hoverMarker.setLatLng(pt);
  });
}

let toastTimer = 0;
function toast(msg: string, ms = 3500) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { t.hidden = true; }, ms);
}

/* ---------- Traitement des tronçons (dans l'ordre, un à la fois) ---------- */
function searchRadius(): number {
  const lat = map.getCenter().lat;
  const mpp = (156543.03 * Math.cos((lat * Math.PI) / 180)) / 2 ** map.getZoom();
  return Math.max(10, Math.min(80, 22 * mpp));
}

type Job = { seg: Segment; kind: 'stroke' | 'points' | 'free'; input: LatLng[] };

function enqueue(job: Job) {
  pendingJobs++;
  render();
  chain = chain.then(() => process(job)).catch(() => {}).finally(() => { pendingJobs--; render(); });
}

async function process({ seg, kind, input }: Job) {
  if (!route.find(seg.id)) return; // annulé entre-temps
  const idx = route.segments.indexOf(seg);
  const prevEnd = idx > 0 ? route.segments[idx - 1].geometry.at(-1)! : null;
  const pts = dedupe(prevEnd ? [prevEnd, ...input] : input);
  if (kind === 'free' || pts.length < 2 || lineLength(pts) < 1) {
    seg.geometry = pts.length >= 2 ? simplify(pts, 2) : [pts[0], pts[0]];
    seg.status = 'ok';
  } else {
    try {
      const res = kind === 'stroke' ? await snapStroke(pts, searchRadius()) : await snapPoints(pts);
      if (!route.find(seg.id)) return;
      // raccord exact avec le tronçon précédent
      seg.geometry = prevEnd ? dedupe([prevEnd, ...res.geometry]) : res.geometry;
      seg.status = 'ok';
      if (res.engine === 'brouter') toast('Calcul fait avec le service de secours (BRouter).');
    } catch {
      if (!route.find(seg.id)) return;
      seg.geometry = simplify(pts, 2);
      seg.status = 'fallback';
      seg.kind = 'free';
      toast('Pas de chemin trouvé ici : tronçon tracé en ligne droite.');
    }
  }
  render();
  await loadElevation(seg);
}

async function loadElevation(seg: Segment) {
  const samples = resample(seg.geometry, ELEVATION_STEP_M);
  try {
    const z = await fetchElevations(samples);
    if (!route.find(seg.id)) return;
    seg.elev = z;
    elevFailed = false;
  } catch {
    if (!route.find(seg.id)) return;
    seg.elev = samples.map(() => null);
    elevFailed = true;
    toast('Altitude indisponible pour le moment : le dénivelé n’est pas calculé.');
  }
}

/** Recalcule l'altitude des tronçons qui n'en ont pas (après inversion ou chargement). */
function refreshMissingElevation() {
  for (const s of route.segments) {
    if (s.status !== 'pending' && (!s.elev || s.elev.length !== resample(s.geometry, ELEVATION_STEP_M).length)) {
      s.elev = null;
      pendingJobs++;
      chain = chain.then(() => loadElevation(s)).catch(() => {}).finally(() => { pendingJobs--; render(); });
    }
  }
  render();
}

function addStroke(stroke: LatLng[]) {
  const pts = dedupe(stroke);
  const len = lineLength(pts);
  if (len < 8 || pts.length < 2) { addPoint(pts[pts.length - 1] ?? stroke[0]); return; }
  const seg = route.add(newSegment(magnet ? 'snap' : 'free', simplify(pts, 2), 'pending'));
  enqueue({ seg, kind: magnet ? 'stroke' : 'free', input: pts });
}

function addPoint(p: LatLng) {
  if (route.empty) {
    const seg = route.add(newSegment('free', [p, p]));
    enqueue({ seg, kind: 'free', input: [p, p] });
    return;
  }
  const end = route.end()!;
  if (haversine(end, p) < 3) return;
  const seg = route.add(newSegment(magnet ? 'snap' : 'free', [end, p], 'pending'));
  enqueue({ seg, kind: magnet ? 'points' : 'free', input: [p] });
}

/* ---------- Dessin au doigt ---------- */
const container = map.getContainer();
let drawing: { id: number; pts: LatLng[] } | null = null;
const activePointers = new Set<number>();

function toLatLng(e: PointerEvent): LatLng {
  const r = container.getBoundingClientRect();
  const ll = map.containerPointToLatLng(L.point(e.clientX - r.left, e.clientY - r.top));
  return [ll.lat, ll.lng];
}
function isOnControl(e: Event) {
  return !!(e.target as HTMLElement).closest('.leaflet-control');
}

container.addEventListener('pointerdown', (e) => {
  activePointers.add(e.pointerId);
  if (mode === 'pan' || isOnControl(e)) return;
  if (activePointers.size > 1) { drawing = null; strokeLine.setLatLngs([]); return; } // 2 doigts : zoom
  if (mode === 'draw') {
    drawing = { id: e.pointerId, pts: [toLatLng(e)] };
    strokeLine.setLatLngs(drawing.pts);
  } else if (mode === 'points') {
    drawing = { id: e.pointerId, pts: [toLatLng(e)] };
  }
});
container.addEventListener('pointermove', (e) => {
  if (!drawing || e.pointerId !== drawing.id) return;
  if (mode === 'draw') {
    drawing.pts.push(toLatLng(e));
    strokeLine.setLatLngs(drawing.pts);
  } else {
    drawing.pts.push(toLatLng(e));
  }
});
const endPointer = (e: PointerEvent, cancel: boolean) => {
  activePointers.delete(e.pointerId);
  if (!drawing || e.pointerId !== drawing.id) return;
  const d = drawing;
  drawing = null;
  strokeLine.setLatLngs([]);
  if (cancel) return;
  if (mode === 'draw') addStroke(d.pts);
  else if (mode === 'points' && lineLength(d.pts) < 15) addPoint(d.pts[0]);
};
container.addEventListener('pointerup', (e) => endPointer(e, false));
container.addEventListener('pointercancel', (e) => endPointer(e, true));

function setMode(m: Mode) {
  mode = m;
  document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === m)));
  if (m === 'draw') { map.dragging.disable(); container.classList.add('drawing'); }
  else if (m === 'points') { map.dragging.enable(); container.classList.add('drawing'); }
  else { map.dragging.enable(); container.classList.remove('drawing'); }
}

/* ---------- Boutons ---------- */
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode as Mode)));
$('#magnet').addEventListener('click', () => {
  magnet = !magnet;
  $('#magnet').setAttribute('aria-pressed', String(magnet));
  toast(magnet ? 'Aimant activé : le tracé suit les chemins.' : 'Tracé libre : en ligne droite, sans suivre les chemins.');
});
$('#undo').addEventListener('click', () => { route.undo(); render(); });
$('#clear').addEventListener('click', () => {
  if (route.empty) return;
  route.clear();
  elevFailed = false;
  render();
  toast('Parcours effacé.');
});
$('#loop').addEventListener('click', () => {
  const a = route.start();
  if (!a || route.isLoop()) return;
  const end = route.end()!;
  const seg = route.add(newSegment(magnet ? 'snap' : 'free', [end, a], 'pending'));
  enqueue({ seg, kind: magnet ? 'points' : 'free', input: [a] });
});

function closeSheets(except?: string) {
  for (const id of ['more', 'layers', 'saved']) if (id !== except) $('#' + id).hidden = true;
  $('#moreBtn').setAttribute('aria-expanded', String(except === 'more'));
}
function toggleSheet(id: string) {
  const el = $('#' + id);
  const open = el.hidden;
  closeSheets(open ? id : undefined);
  el.hidden = !open;
}
$('#moreBtn').addEventListener('click', () => toggleSheet('more'));
$('#layersBtn').addEventListener('click', () => toggleSheet('layers'));
map.on('click', () => closeSheets());
container.addEventListener('pointerdown', () => closeSheets());

$('#reverse').addEventListener('click', () => { route.reverse(); closeSheets(); render(); });
$('#profileBtn').addEventListener('click', () => {
  closeSheets();
  const p = $('#profile');
  p.hidden = !p.hidden;
  if (!p.hidden) renderProfile(); else { hoverMarker?.remove(); hoverMarker = null; }
});

$('#exportBtn').addEventListener('click', async () => {
  closeSheets();
  if (route.empty || lineLength(route.geometry()) < 1) { toast('Trace d’abord un parcours.'); return; }
  const name = `Trace ${new Date().toLocaleDateString('fr-FR')} · ${km(lineLength(route.geometry()))}`;
  const p = route.profile();
  const gpx = p ? toGpx(name, p.pts, p.z) : toGpx(name, route.geometry());
  const file = new File([gpx], fileName(name), { type: 'application/gpx+xml' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('GPX téléchargé : importe-le dans Garmin Connect (Parcours › Importer).', 5000);
});

const dlg = $('#saveDialog') as HTMLDialogElement;
$('#saveBtn').addEventListener('click', () => {
  closeSheets();
  if (route.empty || lineLength(route.geometry()) < 1) { toast('Trace d’abord un parcours.'); return; }
  ($('#saveName') as HTMLInputElement).value = `Parcours ${km(lineLength(route.geometry()))}`;
  dlg.showModal();
});
$('#saveCancel').addEventListener('click', () => dlg.close());
$('#saveForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = ($('#saveName') as HTMLInputElement).value.trim() || 'Parcours';
  const st = route.stats();
  const ok = store.add({ id: String(Date.now()), name, date: new Date().toISOString(), distance: st.distance, up: st.up, data: route.toJSON() });
  dlg.close();
  toast(ok ? `« ${name} » enregistré.` : 'Impossible d’enregistrer sur ce téléphone.');
});

function renderSaved() {
  const ul = $('#savedList');
  ul.replaceChildren();
  const list = store.list();
  if (!list.length) {
    const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'Aucun parcours enregistré pour l’instant.'; ul.append(li); return;
  }
  for (const r of list) {
    const li = document.createElement('li');
    const nm = document.createElement('div'); nm.className = 'nm';
    const b = document.createElement('b'); b.textContent = r.name;
    const sm = document.createElement('small');
    sm.textContent = `${km(r.distance)}${r.up !== null ? ' · D+ ' + Math.round(r.up) + ' m' : ''} · ${new Date(r.date).toLocaleDateString('fr-FR')}`;
    nm.append(b, sm);
    const open = document.createElement('button'); open.type = 'button'; open.textContent = 'Ouvrir';
    open.addEventListener('click', () => {
      const loaded = Route.fromJSON(r.data);
      route.segments = loaded.segments;
      closeSheets();
      const g = route.geometry();
      if (g.length > 1) map.fitBounds(L.latLngBounds(g), { padding: [40, 40] });
      refreshMissingElevation();
    });
    const del = document.createElement('button'); del.type = 'button'; del.textContent = 'Supprimer'; del.setAttribute('aria-label', 'Supprimer ' + r.name);
    del.addEventListener('click', () => { store.remove(r.id); renderSaved(); });
    li.append(nm, open, del);
    ul.append(li);
  }
}
$('#listBtn').addEventListener('click', () => { renderSaved(); toggleSheet('saved'); });

const layersSheet = $('#layers');
for (const l of BASE_LAYERS) {
  const b = document.createElement('button');
  b.type = 'button'; b.dataset.id = l.id; b.setAttribute('role', 'radio'); b.textContent = l.name;
  b.addEventListener('click', () => { setLayer(l.id); closeSheets(); });
  layersSheet.append(b);
}

$('#locate').addEventListener('click', () => {
  if (!navigator.geolocation) { toast('Localisation indisponible sur cet appareil.'); return; }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const ll: LatLng = [pos.coords.latitude, pos.coords.longitude];
      if (!meMarker) meMarker = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#2a6fdb', fillOpacity: 1, interactive: false }).addTo(map);
      else meMarker.setLatLng(ll);
      map.setView(ll, Math.max(map.getZoom(), 15));
    },
    () => toast('Localisation refusée ou impossible.'),
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
  );
});

map.on('moveend', () => {
  const c = map.getCenter();
  settings.center = [c.lat, c.lng];
  settings.zoom = map.getZoom();
  store.saveSettings(settings);
});

/* ---------- Démarrage ---------- */
setLayer(settings.layer);
setMode('draw');
render();
refreshMissingElevation();
if (!route.empty) {
  const g = route.geometry();
  if (g.length > 1 && !settings.center) map.fitBounds(L.latLngBounds(g), { padding: [40, 40] });
}
Pwa.init(() => store.saveCurrent(route.toJSON()));
Iab.init(toast);

/* Accès pour les tests de bout en bout. */
(window as unknown as { __trace: object }).__trace = { route, map, setMode, Pwa };
