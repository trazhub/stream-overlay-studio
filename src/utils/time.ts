const pad = (n: number) => String(n).padStart(2, '0');

/** MM:SS, growing to H:MM:SS and "Nd HH:MM:SS" when needed. */
export function formatRemaining(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const tail = `${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  if (days > 0) return `${days}d ${pad(hours)}:${tail}`;
  return hours > 0 ? `${hours}:${tail}` : tail;
}

export function formatMmSs(totalSeconds: number): string {
  return `${pad(Math.floor(totalSeconds / 60))}:${pad(totalSeconds % 60)}`;
}

/** Parses "MM:SS" or plain minutes. Returns null when invalid or zero. */
export function parseMmSs(text: string): number | null {
  const match = /^\s*(\d{1,4})(?::([0-5]?\d))?\s*$/.exec(text);
  if (!match) return null;
  const seconds = Number(match[1]) * 60 + Number(match[2] ?? 0);
  return seconds > 0 && seconds <= 359_999 ? seconds : null;
}

/** Epoch ms to the local-time value a datetime-local input expects. */
export function toDateTimeLocal(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
