/* Mise en forme des nombres, à la française. */

export function km(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 2 : 1).replace('.', ',')} km`;
}

export function meters(m: number | null): string {
  return m === null ? '…' : `${Math.round(m)} m`;
}
