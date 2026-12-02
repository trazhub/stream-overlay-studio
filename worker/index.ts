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
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 30;
const MAX_RATE_ENTRIES = 2000;

/** Best effort only: Cloudflare may run several copies of the relay, each with its own memory. */
const cache = new Map<string, { count: number; at: number }>();
/** Coalesces concurrent lookups for the same channel so a burst spends one upstream call. */
const inFlight = new Map<string, Promise<number>>();
const rateWindows = new Map<string, { count: number; resetAt: number }>();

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

/** Simple per-IP fixed-window limiter to protect daily API quota from scripted floods. */
function checkRateLimit(request: Request): number | null {
  const ip = request.headers.get('CF-Connecting-IP')?.trim();
  if (!ip) return null;
  const now = Date.now();
  const entry = rateWindows.get(ip);
  if (!entry || now >= entry.resetAt) {
    if (rateWindows.size >= MAX_RATE_ENTRIES) {
      const oldest = rateWindows.keys().next().value;
      if (oldest !== undefined) rateWindows.delete(oldest);
    }
    rateWindows.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return null;
  }
  if (entry.count >= RATE_LIMIT) {
    return Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
  }
  entry.count += 1;
  return null;
}

function setCached(key: string, count: number): void {
  if (cache.has(key)) cache.delete(key);
  else if (cache.size >= MAX_CACHED) {
    // Evict the oldest entry instead of wiping the whole cache.
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { count, at: Date.now() });
}

export function __resetWorkerStateForTests(): void {
  cache.clear();
  inFlight.clear();
  rateWindows.clear();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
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

    const retryAfter = checkRateLimit(request);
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
    if (cached && Date.now() - cached.at < CACHE_MS) return reply({ count: cached.count });

    try {
      let pending = inFlight.get(key);
      if (!pending) {
        pending = lookUp(AbortSignal.timeout(8000)).finally(() => {
          inFlight.delete(key);
        });
        inFlight.set(key, pending);
      }
      const count = await pending;
      setCached(key, count);
      return reply({ count });
    } catch (error) {
      // Only our own messages are passed on, so nothing about the key can leak.
      const known = error instanceof YouTubeError || error instanceof KickError;
      const message = known ? error.message : 'Could not reach the platform.';
      return reply({ error: message }, 502);
    }
  },
};
