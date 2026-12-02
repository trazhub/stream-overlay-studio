import { useCallback, useEffect, useState } from 'react';
import { RELAY_URL } from '../../config/relay';
import { parseSlug } from '../../utils/kick';
import { parseChannel } from '../../utils/youtube';

export type RelayPlatform = 'youtube' | 'kick';

const storageKey = (platform: RelayPlatform) => `overlay-studio:${platform}`;
/** Everyone shares one daily YouTube quota, so checks are spaced out. */
const POLL_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

interface Settings {
  channel: string;
}

class RelayError extends Error {}

async function relayCount(platform: RelayPlatform, channel: string, signal: AbortSignal): Promise<number> {
  if (!RELAY_URL) throw new RelayError('Relay is not configured.');
  if (platform === 'youtube' && !parseChannel(channel)) throw new RelayError('Enter a handle such as @yourchannel.');
  if (platform === 'kick' && !parseSlug(channel)) throw new RelayError('Enter a Kick channel name.');
  const url = new URL(RELAY_URL);
  url.searchParams.set('platform', platform);
  url.searchParams.set('channel', channel);
  const fetchSignal =
    typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
      : signal;
  const response = await fetch(url, { signal: fetchSignal });
  let body: { count?: unknown; error?: unknown } = {};
  try {
    body = (await response.json()) as { count?: unknown; error?: unknown };
  } catch {
    if (response.status === 429) throw new RelayError('Too many requests. Trying again in 5 minutes.');
    throw new RelayError('Could not reach the relay.');
  }
  if (response.ok && typeof body.count === 'number' && Number.isFinite(body.count)) return body.count;
  throw new RelayError(typeof body.error === 'string' ? body.error : 'Could not get the count.');
}

export interface RelayCount {
  settings: Settings | null;
  count: number | null;
  checkedAt: number | null;
  error: string;
  start: (settings: Settings) => void;
  stop: () => void;
}

function savedSettings(platform: RelayPlatform): Settings | null {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(platform)) ?? 'null') as Partial<Settings> | null;
    return RELAY_URL && typeof saved?.channel === 'string' ? { channel: saved.channel } : null;
  } catch {
    return null;
  }
}

export function useRelayCount(platform: RelayPlatform): RelayCount {
  const [settings, setSettings] = useState(() => savedSettings(platform));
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
        const count = await relayCount(platform, settings.channel, abort.signal);
        if (!abort.signal.aborted) setResult({ count, checkedAt: Date.now(), error: '' });
      } catch (error) {
        if (abort.signal.aborted) return;
        const message = error instanceof RelayError ? error.message : 'Could not reach the relay.';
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
  }, [platform, settings]);

  const start = useCallback((next: Settings) => {
    try {
      localStorage.setItem(storageKey(platform), JSON.stringify(next));
    } catch {
      // Not remembered: the user enters it again next time.
    }
    setSettings(next);
  }, [platform]);

  const stop = useCallback(() => {
    try {
      localStorage.removeItem(storageKey(platform));
    } catch {
      // Nothing stored.
    }
    setSettings(null);
  }, [platform]);

  return { settings, ...result, start, stop };
}
