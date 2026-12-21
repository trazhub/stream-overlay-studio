import type { AppUpdate } from './desktop';

/** Where the desktop app's update check has got to. */
export type UpdateState =
  | { phase: 'idle' }
  | { phase: 'checking' }
  | { phase: 'current' }
  | { phase: 'available'; update: AppUpdate }
  | { phase: 'installing'; update: AppUpdate }
  /** `update` is set when an install failed, so it can be tried again. */
  | { phase: 'error'; message: string; update?: AppUpdate };

/** "3.7 MB", or nothing if the size is unknown. */
export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** The automatic check looks at most this often, so a shared network does not use up GitHub's allowance. */
export const AUTO_CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/** Whether the automatic check is due. `last` is when it last ran. */
export function shouldCheckNow(now: number, last: number | null): boolean {
  if (last === null) return true;
  // A clock set backwards must not stop checks for good.
  if (last > now) return true;
  return now - last >= AUTO_CHECK_EVERY_MS;
}
