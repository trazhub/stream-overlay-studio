/** How long one pass of the credits takes: the text and the screen height both have to scroll by. */
export function creditsDurationMs(contentHeight: number, viewportHeight: number, speed: number): number {
  const distance = Math.max(0, contentHeight) + Math.max(0, viewportHeight);
  return Math.max(1000, (distance / Math.max(1, speed)) * 1000);
}

export interface Restart {
  key: string;
  n: number;
}

/**
 * Counts how many times the timing has changed. The widget switches between two identical keyframe
 * names by the parity of n, which restarts the roll without replacing the element that is measured.
 */
export function nextRestart(previous: Restart, key: string): Restart {
  return previous.key === key ? previous : { key, n: previous.n + 1 };
}
