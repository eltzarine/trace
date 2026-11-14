/* ================= Appli installable + bandeau de mise à jour (même brique que Midheim et FGC 2026) =================
   Service worker versionné à chaque publication, bandeau « Nouvelle version disponible ».
   Ici la mise à jour n'est pas obligatoire : le parcours en cours est enregistré avant de recharger.
   Inactif hors HTTPS ou sans manifeste. */

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T | null;

export const Pwa = {
  on: false,
  waiting: null as ServiceWorker | null,
  reg: null as ServiceWorkerRegistration | null,
  clicked: false,
  reloading: false,
  lastCheck: 0,
  beforeUpdate: (() => {}) as () => void,

  init(beforeUpdate: () => void) {
    this.beforeUpdate = beforeUpdate;
    this.on = !!document.querySelector('link[rel="manifest"]') && 'serviceWorker' in navigator && window.isSecureContext;
    if (!this.on) return;
    navigator.serviceWorker
      .register('sw.js', { scope: './', updateViaCache: 'none' })
      .then((reg) => {
        this.reg = reg;
        if (reg.waiting && navigator.serviceWorker.controller) this.offer(reg.waiting);
        this.track(reg.installing);
        reg.addEventListener('updatefound', () => this.track(reg.installing));
        this.lastCheck = Date.now();
        setInterval(() => this.check(), 10 * 60000);
      })
      .catch(() => { /* PWA indisponible : l'appli fonctionne quand même */ });
    /* Retour sur l'appli (onglet réactivé, téléphone déverrouillé, réseau revenu) : vérification immédiate. */
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.check(); });
    addEventListener('online', () => this.check());
    addEventListener('pageshow', (e) => { if ((e as PageTransitionEvent).persisted) this.check(); });
    $('#updateBtn')?.addEventListener('click', () => this.apply());
    $('#updateLater')?.addEventListener('click', () => this.hide());
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (this.clicked) this.reload(); });
  },

  /* « Mettre à jour » : on enregistre le parcours, on active la nouvelle version, puis on recharge. */
  apply() {
    const btn = $('#updateBtn');
    if (this.clicked) return;
    this.clicked = true;
    if (btn) { btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Mise à jour…'; }
    try { this.beforeUpdate(); } catch { /* rien */ }
    if (!this.waiting || this.waiting.state !== 'installed') { this.reload(); return; }
    this.waiting.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(() => this.reload(), 4000);
  },
  reload() { if (this.reloading) return; this.reloading = true; location.reload(); },
  offer(sw: ServiceWorker | null) {
    this.waiting = sw;
    const b = $('#updateBanner');
    if (b && b.hidden) { b.hidden = false; document.documentElement.classList.add('has-update'); }
  },
  hide() { const b = $('#updateBanner'); if (b) b.hidden = true; document.documentElement.classList.remove('has-update'); },
  /* Suit un service worker en cours d'installation jusqu'à ce qu'il attende son tour. */
  track(sw: ServiceWorker | null) {
    if (!sw) return;
    const done = () => { if (sw.state === 'installed' && navigator.serviceWorker.controller) this.offer(sw); };
    done();
    sw.addEventListener('statechange', done);
  },
  /* Cherche une nouvelle version (au plus une fois par minute, sauf si on force). */
  check(force = false) {
    if (!this.reg || !navigator.onLine || (!force && Date.now() - this.lastCheck < 60000)) return Promise.resolve();
    this.lastCheck = Date.now();
    return this.reg.update().catch(() => {});
  },
};

/* ================= Navigateur intégré (Messenger, Facebook, Instagram…) =================
   Un lien ouvert depuis une appli s'affiche dans son navigateur intégré : les parcours y restent
   enfermés et l'appli ne s'installe pas. On le détecte et on propose d'ouvrir le vrai navigateur. */
export const Iab = {
  APPS: [
    [/MessengerForiOS|MessengerLite|Orca-Android/, 'Messenger'], [/FBAN|FBAV|FB_IAB|FBIOS|FB4A/, 'Facebook ou Messenger'],
    [/Instagram/, 'Instagram'], [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'], [/Snapchat/, 'Snapchat'],
    [/LinkedInApp/, 'LinkedIn'], [/\bLine\//, 'LINE'], [/; wv\)/, 'une appli'],
  ] as [RegExp, string][],
  detect(ua = navigator.userAgent) { for (const [re, n] of this.APPS) if (re.test(ua)) return n; return null; },
  ios(ua = navigator.userAgent) { return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); },
  android(ua = navigator.userAgent) { return /Android/.test(ua); },
  url() { return location.href.split(/[?#]/)[0]; },
  openUrl() {
    const u = this.url();
    if (this.ios()) return 'x-safari-' + u;
    if (this.android()) {
      const p = new URL(u);
      return 'intent://' + p.host + p.pathname + p.search + '#Intent;scheme=' + p.protocol.replace(':', '') +
        ';action=android.intent.action.VIEW;S.browser_fallback_url=' + encodeURIComponent(u) + ';end';
    }
    return u;
  },
  init(toast: (m: string) => void) {
    const app = this.detect();
    const box = $('#iabBox');
    if (!app || !box) return;
    const nav = this.ios() ? 'Safari' : this.android() ? 'Chrome' : 'ton navigateur';
    const appEl = $('#iabApp');
    if (appEl) appEl.textContent = app === 'une appli' ? 'le navigateur intégré d’une appli' : 'le navigateur de ' + app;
    box.querySelectorAll('.iab-nav').forEach((e) => { e.textContent = nav; });
    box.hidden = false;
    $('#iabOpen')?.addEventListener('click', () => { try { location.href = this.openUrl(); } catch { /* rien */ } });
    $('#iabCopy')?.addEventListener('click', async () => {
      const u = this.url();
      let ok = false;
      try { await navigator.clipboard.writeText(u); ok = true; } catch { /* rien */ }
      toast(ok ? 'Lien copié : colle-le dans ' + nav + '.' : 'Copie impossible : le lien est ' + u);
    });
    $('#iabClose')?.addEventListener('click', () => { box.hidden = true; });
  },
};
