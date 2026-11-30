import { useCallback, useEffect, useState } from 'react';
import { RELAY_URL } from '../../config/relay';
import { parseChannel } from '../../utils/youtube';

const STORAGE_KEY = 'overlay-studio:youtube';
/** Everyone shares one daily YouTube quota, so checks are spaced out. */
const POLL_MS = 5 * 60_000;

interface Settings {
  channel: string;
}

class RelayError extends Error {}

async function relayCount(channel: string, signal: AbortSignal): Promise<number> {
  if (!parseChannel(channel)) throw new RelayError('Enter a handle such as @yourchannel.');
  const url = new URL(RELAY_URL);
  url.searchParams.set('channel', channel);
  const body = (await (await fetch(url, { signal })).json()) as { count?: unknown; error?: unknown };
  if (typeof body.count === 'number') return body.count;
  throw new RelayError(typeof body.error === 'string' ? body.error : 'Could not get the count.');
}

export interface YouTubeCount {
  settings: Settings | null;
  count: number | null;
  checkedAt: number | null;
  error: string;
  start: (settings: Settings) => void;
  stop: () => void;
}

function savedSettings(): Settings | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Settings> | null;
    return RELAY_URL && typeof saved?.channel === 'string' ? { channel: saved.channel } : null;
  } catch {
    return null;
  }
}

export function useYouTubeCount(): YouTubeCount {
  const [settings, setSettings] = useState(savedSettings);
  const [result, setResult] = useState<{ count: number | null; checkedAt: number | null; error: string }>({
    count: null,
    checkedAt: null,
    error: '',
  });

  useEffect(() => {
    setResult({ count: null, checkedAt: null, error: '' });
    if (!settings) return;
    const abort = new AbortController();
    const check = async () => {
      try {
        const count = await relayCount(settings.channel, abort.signal);
        if (!abort.signal.aborted) setResult({ count, checkedAt: Date.now(), error: '' });
      } catch (error) {
        if (abort.signal.aborted) return;
        const message = error instanceof RelayError ? error.message : 'Could not reach the YouTube relay.';
        // The last good count stays on screen while a later check fails.
        setResult((r) => ({ ...r, error: message }));
      }
    };
    void check();
    const id = window.setInterval(() => void check(), POLL_MS);
    return () => {
      abort.abort();
      window.clearInterval(id);
    };
  }, [settings]);

  const start = useCallback((next: Settings) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Not remembered: the user enters it again next time.
    }
    setSettings(next);
  }, []);

  const stop = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing stored.
    }
    setSettings(null);
  }, []);

  return { settings, ...result, start, stop };
}
