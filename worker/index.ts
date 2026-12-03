import { fetchKickCount, KickError, parseSlug } from '../src/utils/kick';
import { fetchSubscriberCount, parseChannel, YouTubeError } from '../src/utils/youtube';

export interface Env {
  YOUTUBE_API_KEY?: string;
  KICK_CLIENT_ID?: string;
  KICK_CLIENT_SECRET?: string;
  /** One origin, or several separated by commas. */
  ALLOWED_ORIGIN: string;
}

const CACHE_MS = 4 * 60_000;
const MAX_CACHED = 1000;
/** Failures such as a mistyped handle are remembered too, or each repeat would spend quota. */
const ERROR_CACHE_MS = 60_000;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 30;
const MAX_RATE_ENTRIES = 2000;
const DAY_MS = 24 * 60 * 60_000;
/**
 * New YouTube lookups one address may cause per day; each costs one of 10,000 quota units.
 * A Studio left open all day needs under 300.
 */
const DAILY_LOOKUPS = 500;

/** Best effort only: Cloudflare may run several copies of the relay, each with its own memory. */
const cache = new Map<string, ({ count: number } | { error: string }) & { at: number }>();
/** Coalesces concurrent lookups for the same channel so a burst spends one upstream call. */
const inFlight = new Map<string, Promise<number>>();
type Windows = Map<string, { count: number; resetAt: number }>;
const rateWindows: Windows = new Map();
const dailyLookups: Windows = new Map();

const isLocal = (origin: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

function isOriginAllowed(origin: string, allowedList: string | undefined): boolean {
  if (!origin) return false;
  if (isLocal(origin)) return true;
  const allowed = (allowedList ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return allowed.includes(origin);
}

/** One IPv6 user usually holds a whole /64, so those addresses share a limit. */
function rateKey(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head = '', tail] = ip.toLowerCase().split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const end = tail ? tail.split(':') : [];
    while (groups.length + end.length < 8) groups.push('0');
    groups.push(...end);
  }
  return groups.slice(0, 4).join(':');
}

/** Simple per-IP fixed-window limiter. Returns the seconds to wait once the limit is reached. */
function checkLimit(request: Request, windows: Windows, limit: number, windowMs: number): number | null {
  const address = request.headers.get('CF-Connecting-IP')?.trim();
  if (!address) return null;
  const ip = rateKey(address);
  const now = Date.now();
  const entry = windows.get(ip);
  if (!entry || now >= entry.resetAt) {
    if (windows.size >= MAX_RATE_ENTRIES) {
      const oldest = windows.keys().next().value;
      if (oldest !== undefined) windows.delete(oldest);
    }
    windows.set(ip, { count: 1, resetAt: now + windowMs });
    return null;
  }
  if (entry.count >= limit) {
    return Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
  }
  entry.count += 1;
  return null;
}

function setCached(key: string, result: { count: number } | { error: string }): void {
  if (cache.has(key)) cache.delete(key);
  else if (cache.size >= MAX_CACHED) {
    // Evict the oldest entry instead of wiping the whole cache.
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { ...result, at: Date.now() });
}

export function __resetWorkerStateForTests(): void {
  cache.clear();
  inFlight.clear();
  rateWindows.clear();
  dailyLookups.clear();
}

export default {
  async fetch(request: Request, env: Env, ctx?: { waitUntil(promise: Promise<unknown>): void }): Promise<Response> {
    const origin = request.headers.get('Origin')?.trim() ?? '';
    // Stops other websites using the quota. It cannot stop scripts that fake the header.
    if (!isOriginAllowed(origin, env.ALLOWED_ORIGIN)) {
      return new Response('Forbidden', {
        status: 403,
        headers: { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' },
      });
    }

    const baseHeaders = {
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
      'X-Content-Type-Options': 'nosniff',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...baseHeaders,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    const reply = (body: object, status = 200, extra?: Record<string, string>) =>
      Response.json(body, {
        status,
        headers: {
          ...baseHeaders,
          'Cache-Control': status === 200 ? 'private, max-age=60' : 'no-store',
          ...extra,
        },
      });

    if (request.method !== 'GET') return reply({ error: 'Only GET is supported.' }, 405, { Allow: 'GET, OPTIONS' });

    const retryAfter = checkLimit(request, rateWindows, RATE_LIMIT, RATE_WINDOW_MS);
    if (retryAfter !== null) {
      return reply({ error: 'Too many requests. Try again in a moment.' }, 429, { 'Retry-After': String(retryAfter) });
    }

    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return reply(
        {
          status: 'ok',
          services: {
            youtube: { configured: Boolean(env.YOUTUBE_API_KEY) },
            kick: { configured: Boolean(env.KICK_CLIENT_ID && env.KICK_CLIENT_SECRET) },
          },
          timestamp: new Date().toISOString(),
        },
        200,
        { 'Cache-Control': 'no-store' },
      );
    }

    const params = url.searchParams;
    const platform = params.get('platform') ?? 'youtube';
    const channel = params.get('channel') ?? '';
    let key: string;
    let lookUp: (signal: AbortSignal) => Promise<number>;

    if (platform === 'kick') {
      const slug = parseSlug(channel);
      if (!slug) return reply({ error: 'Enter a Kick channel name.' }, 400);
      const { KICK_CLIENT_ID: clientId, KICK_CLIENT_SECRET: clientSecret } = env;
      if (!clientId || !clientSecret) return reply({ error: 'Kick counting is not switched on yet.' }, 503);
      key = `kick:${slug}`;
      lookUp = (signal) => fetchKickCount({ clientId, clientSecret }, slug, signal);
    } else if (platform === 'youtube') {
      const target = parseChannel(channel);
      if (!target) return reply({ error: 'Enter a handle such as @yourchannel.' }, 400);
      const apiKey = env.YOUTUBE_API_KEY;
      if (!apiKey) return reply({ error: 'YouTube counting is not switched on yet.' }, 503);
      // Handles are not case sensitive, channel IDs are.
      key = 'id' in target ? `yt:${target.id}` : `yt:${target.forHandle.toLowerCase()}`;
      lookUp = (signal) => fetchSubscriberCount(apiKey, channel, signal);
    } else {
      return reply({ error: 'Unsupported platform.' }, 400);
    }

    const cached = cache.get(key);
    if (cached) {
      const age = Date.now() - cached.at;
      if ('count' in cached) {
        if (age < CACHE_MS) return reply({ count: cached.count });
      } else if (age < ERROR_CACHE_MS) return reply({ error: cached.error }, 502);
    }

    try {
      let pending = inFlight.get(key);
      if (!pending) {
        // Only lookups that reach YouTube count: cached and shared answers cost nothing.
        const wait = platform === 'youtube' ? checkLimit(request, dailyLookups, DAILY_LOOKUPS, DAY_MS) : null;
        if (wait !== null) {
          return reply({ error: 'Daily lookup limit reached for your network.' }, 429, { 'Retry-After': String(wait) });
        }
        pending = lookUp(AbortSignal.timeout(8000)).finally(() => {
          inFlight.delete(key);
        });
        inFlight.set(key, pending);
        // Others may be waiting on this lookup, so it must finish even if its first caller leaves.
        ctx?.waitUntil(pending.catch(() => {}));
      }
      const count = await pending;
      setCached(key, { count });
      return reply({ count });
    } catch (error) {
      // Only our own messages are passed on, so nothing about the key can leak.
      const known = error instanceof YouTubeError || error instanceof KickError;
      const message = known ? error.message : 'Could not reach the platform.';
      if (known) setCached(key, { error: message });
      return reply({ error: message }, 502);
    }
  },
};
