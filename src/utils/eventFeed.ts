/** The recent-events list: newest first, bounded, and never the same event twice. */
export interface FeedEntry {
  id: string;
  name: string;
  /** True for test alerts, so they are never mistaken for real subscribers. */
  mock?: boolean;
}

const MAX_REMEMBERED = 500;

export interface EventFeed {
  /** Returns false if this id was already added. */
  add: (entry: FeedEntry, max: number) => boolean;
  trim: (max: number) => void;
  items: () => FeedEntry[];
}

export function createEventFeed(): EventFeed {
  let list: FeedEntry[] = [];
  const seen = new Set<string>();
  return {
    add(entry, max) {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      if (seen.size > MAX_REMEMBERED) seen.delete(seen.values().next().value as string);
      list = [entry, ...list].slice(0, Math.max(1, max));
      return true;
    },
    trim(max) {
      list = list.slice(0, Math.max(1, max));
    },
    items: () => list,
  };
}
