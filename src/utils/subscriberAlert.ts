/** Subscriber alerts: the Studio raises an event in OBS, and the matching alert overlay shows it. */

/** Name of the window event that OBS raises inside every Browser Source. */
export const ALERT_EVENT = 'overlay-studio:alert';

export interface AlertPayload {
  id: string;
  name: string;
  /** True for test alerts. Real subscribers never carry it. */
  mock?: boolean;
}

const MAX_NAME = 60;
const FALLBACK_NAME = 'Someone new';
// Control characters and invisible direction overrides could disguise or reorder the text.
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;

/** Plain text safe to show: no control or direction characters, single spaces, bounded length. */
export function cleanText(text: string, max: number): string {
  return text.replace(/[\t\n\r]/g, ' ').replace(UNSAFE, '').replace(/ {2,}/g, ' ').trim().slice(0, max).trim();
}

function cleanName(name: string): string {
  return cleanText(name, MAX_NAME) || FALLBACK_NAME;
}

/** Event data holds only the overlay's ID and a public channel name, never a token or password. */
export function alertEventData(liveId: string, alert: AlertPayload): Record<string, string> {
  return { alert: JSON.stringify({ liveId, id: alert.id, name: alert.name, ...(alert.mock ? { mock: true } : {}) }) };
}

/** Returns the alert if the event is meant for this overlay, otherwise null. */
export function readAlertEvent(detail: unknown, liveId: string): AlertPayload | null {
  try {
    const text = (detail as { alert?: unknown } | null)?.alert;
    if (typeof text !== 'string') return null;
    const data = JSON.parse(text) as { liveId?: unknown; id?: unknown; name?: unknown; mock?: unknown } | null;
    if (!data || data.liveId !== liveId) return null;
    if (typeof data.id !== 'string' || data.id.length < 1 || data.id.length > 80) return null;
    const name = cleanName(typeof data.name === 'string' ? data.name : '');
    return data.mock === true ? { id: data.id, name, mock: true } : { id: data.id, name };
  } catch {
    return null;
  }
}

/** Returns a function that is true the first time it sees an id, remembering a bounded number. */
export function createAlertDeduper(max = 200): (id: string) => boolean {
  const seen = new Set<string>();
  return (id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    if (seen.size > max) seen.delete(seen.values().next().value as string);
    return true;
  };
}
