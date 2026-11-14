/* Outils réseau : file d'attente avec intervalle minimal entre requêtes, et délai maximal. */
import { REQUEST_TIMEOUT_MS } from './config';

export class Throttle {
  private last = 0;
  private chain: Promise<unknown> = Promise.resolve();
  constructor(private minIntervalMs: number, private now: () => number = () => Date.now()) {}

  /** Exécute `fn` en respectant l'intervalle minimal, dans l'ordre d'appel. */
  run<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.chain.then(async () => {
      const wait = this.last + this.minIntervalMs - this.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.last = this.now();
      return fn();
    });
    this.chain = p.catch(() => undefined);
    return p;
  }
}

export class HttpError extends Error {
  constructor(public status: number, public body: string) {
    super('HTTP ' + status);
  }
}

export async function fetchJson<T = unknown>(url: string, init?: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    const text = await res.text();
    if (!res.ok) throw new HttpError(res.status, text);
    return JSON.parse(text) as T;
  } finally {
    clearTimeout(t);
  }
}
