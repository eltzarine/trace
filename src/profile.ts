/* Profil d'altitude en SVG, touchable : renvoie la distance pointée pour placer un repère sur la carte. */
import { km } from './format';

const NS = 'http://www.w3.org/2000/svg';

export function drawProfile(
  host: HTMLElement,
  d: number[],
  z: number[],
  onPoint: (index: number | null) => void,
): void {
  host.replaceChildren();
  if (d.length < 2) return;
  const W = Math.max(240, host.clientWidth || 320);
  const H = 110;
  const m = { t: 10, r: 8, b: 18, l: 36 };
  const total = d[d.length - 1] || 1;
  let lo = Math.min(...z), hi = Math.max(...z);
  if (hi - lo < 20) { const mid = (hi + lo) / 2; lo = mid - 10; hi = mid + 10; }
  const x = (v: number) => m.l + (v / total) * (W - m.l - m.r);
  const y = (v: number) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', String(W));
  svg.setAttribute('height', String(H));
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Profil d'altitude de ${Math.round(lo)} à ${Math.round(hi)} m sur ${km(total)}`);

  const pts = d.map((v, i) => `${x(v).toFixed(1)},${y(z[i]).toFixed(1)}`);
  const area = document.createElementNS(NS, 'path');
  area.setAttribute('d', `M${x(0)},${H - m.b} L${pts.join(' L')} L${x(total)},${H - m.b} Z`);
  area.setAttribute('class', 'pf-area');
  const line = document.createElementNS(NS, 'path');
  line.setAttribute('d', `M${pts.join(' L')}`);
  line.setAttribute('class', 'pf-line');

  const label = (txt: string, lx: number, ly: number, anchor = 'end') => {
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', String(lx)); t.setAttribute('y', String(ly));
    t.setAttribute('text-anchor', anchor); t.setAttribute('class', 'pf-ax');
    t.textContent = txt; return t;
  };
  svg.append(area, line,
    label(`${Math.round(hi)} m`, m.l - 4, y(hi) + 4), label(`${Math.round(lo)} m`, m.l - 4, y(lo) + 4),
    label('0', x(0), H - 4, 'start'), label(km(total), x(total), H - 4));

  const cursor = document.createElementNS(NS, 'line');
  cursor.setAttribute('class', 'pf-cursor');
  cursor.setAttribute('y1', String(m.t)); cursor.setAttribute('y2', String(H - m.b));
  cursor.style.display = 'none';
  const tip = label('', 0, m.t + 10, 'start');
  tip.setAttribute('class', 'pf-tip');
  svg.append(cursor, tip);

  const pick = (ev: PointerEvent) => {
    const r = svg.getBoundingClientRect();
    const v = ((ev.clientX - r.left) / r.width) * W;
    const dist = Math.max(0, Math.min(total, ((v - m.l) / (W - m.l - m.r)) * total));
    let i = 0;
    while (i < d.length - 1 && d[i] < dist) i++;
    cursor.setAttribute('x1', String(x(d[i]))); cursor.setAttribute('x2', String(x(d[i])));
    cursor.style.display = '';
    tip.textContent = `${km(d[i])} · ${Math.round(z[i])} m`;
    const tx = x(d[i]);
    tip.setAttribute('x', String(tx > W / 2 ? tx - 6 : tx + 6));
    tip.setAttribute('text-anchor', tx > W / 2 ? 'end' : 'start');
    onPoint(i);
  };
  svg.addEventListener('pointerdown', (e) => { svg.setPointerCapture(e.pointerId); pick(e); });
  svg.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') pick(e); });
  svg.addEventListener('pointerleave', () => { cursor.style.display = 'none'; tip.textContent = ''; onPoint(null); });
  host.append(svg);
}
