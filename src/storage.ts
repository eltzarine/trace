/* Parcours gardés sur le téléphone (localStorage). Tout est protégé : l'appli marche sans. */

const CURRENT = 'trace.current';
const SAVED = 'trace.saved';
const SETTINGS = 'trace.settings';

export interface SavedRoute { id: string; name: string; date: string; distance: number; up: number | null; data: unknown }
export interface Settings { layer: string; center?: [number, number]; zoom?: number }

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch { return fallback; }
}
function write(key: string, value: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export const store = {
  current: () => read<unknown>(CURRENT, null),
  saveCurrent: (data: unknown) => write(CURRENT, data),
  list: () => read<SavedRoute[]>(SAVED, []),
  add(r: SavedRoute) { const l = store.list().filter((x) => x.id !== r.id); l.unshift(r); return write(SAVED, l); },
  remove(id: string) { return write(SAVED, store.list().filter((x) => x.id !== id)); },
  settings: () => read<Settings>(SETTINGS, { layer: 'plan-ign' }),
  saveSettings: (s: Settings) => write(SETTINGS, s),
};
