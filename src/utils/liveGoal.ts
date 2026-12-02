/** Live goal updates: the Studio sends the goal through OBS to the matching Browser Source. */
import type { GoalConfig } from '../types/widget';
import { sanitizeConfig } from './sanitize';

/** Name of the window event that OBS raises inside every Browser Source. */
export const LIVE_EVENT = 'overlay-studio:goal';

export function newLiveId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  }
  return Math.random().toString(36).slice(2, 10);
}

const storageKey = (liveId: string) => `overlay-studio:live:${liveId}`;

/** Returns the pushed goal if the event is meant for this overlay, otherwise null. */
export function readLiveEvent(detail: unknown, liveId: string): GoalConfig | null {
  try {
    const text = (detail as { config?: unknown } | null)?.config;
    if (typeof text !== 'string') return null;
    const config = sanitizeConfig(JSON.parse(text));
    return config.type === 'goal' && config.liveId === liveId ? config : null;
  } catch {
    return null;
  }
}

/** Remembers the last pushed goal, tied to the URL it was received on. */
export function saveLive(config: GoalConfig, search: string): void {
  if (!config.liveId) return;
  try {
    localStorage.setItem(storageKey(config.liveId), JSON.stringify({ search, config }));
  } catch {
    // Storage blocked: a reload falls back to the URL until the Studio sends again.
  }
}

/** The remembered goal, unless the source has since been given a different URL. */
export function loadLive(liveId: string, search: string): GoalConfig | null {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(liveId)) ?? 'null') as {
      search?: unknown;
      config?: unknown;
    } | null;
    if (saved?.search !== search) return null;
    return readLiveEvent({ config: JSON.stringify(saved.config) }, liveId);
  } catch {
    return null;
  }
}
