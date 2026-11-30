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
/** Best effort only: Cloudflare may run several copies of the relay, each with its own cache. */
const cache = new Map<string, { count: number; at: number }>();

const isLocal = (origin: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin') ?? '';
    // Stops other websites using the quota. It cannot stop scripts that fake the header.
    const allowed = env.ALLOWED_ORIGIN.split(',').map((o) => o.trim());
    if (!allowed.includes(origin) && !isLocal(origin)) return new Response('Forbidden', { status: 403 });

    const reply = (body: object, status = 200) =>
      Response.json(body, { status, headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } });

    if (request.method !== 'GET') return reply({ error: 'Only GET is supported.' }, 405);
    const params = new URL(request.url).searchParams;
    const channel = params.get('channel') ?? '';
    let key: string;
    let lookUp: (signal: AbortSignal) => Promise<number>;

    if (params.get('platform') === 'kick') {
      const slug = parseSlug(channel);
      if (!slug) return reply({ error: 'Enter a Kick channel name.' }, 400);
      const { KICK_CLIENT_ID: clientId, KICK_CLIENT_SECRET: clientSecret } = env;
      if (!clientId || !clientSecret) return reply({ error: 'Kick counting is not switched on yet.' }, 503);
      key = `kick:${slug}`;
      lookUp = (signal) => fetchKickCount({ clientId, clientSecret }, slug, signal);
    } else {
      const target = parseChannel(channel);
      if (!target) return reply({ error: 'Enter a handle such as @yourchannel.' }, 400);
      const apiKey = env.YOUTUBE_API_KEY;
      if (!apiKey) return reply({ error: 'YouTube counting is not switched on yet.' }, 503);
      // Handles are not case sensitive, channel IDs are.
      key = 'id' in target ? target.id : target.forHandle.toLowerCase();
      lookUp = (signal) => fetchSubscriberCount(apiKey, channel, signal);
    }

    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < CACHE_MS) return reply({ count: cached.count });

    try {
      const count = await lookUp(AbortSignal.timeout(8000));
      if (cache.size >= MAX_CACHED) cache.clear();
      cache.set(key, { count, at: Date.now() });
      return reply({ count });
    } catch (error) {
      // Only our own messages are passed on, so nothing about the key can leak.
      const known = error instanceof YouTubeError || error instanceof KickError;
      const message = known ? error.message : 'Could not reach the platform.';
      return reply({ error: message }, 502);
    }
  },
};
