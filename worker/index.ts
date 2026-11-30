import { fetchSubscriberCount, parseChannel, YouTubeError } from '../src/utils/youtube';

export interface Env {
  YOUTUBE_API_KEY?: string;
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
    const channel = new URL(request.url).searchParams.get('channel') ?? '';
    const target = parseChannel(channel);
    if (!target) return reply({ error: 'Enter a handle such as @yourchannel.' }, 400);
    if (!env.YOUTUBE_API_KEY) return reply({ error: 'YouTube counting is not switched on yet.' }, 503);

    // Handles are not case sensitive, channel IDs are.
    const key = 'id' in target ? target.id : target.forHandle.toLowerCase();
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < CACHE_MS) return reply({ count: cached.count });

    try {
      const count = await fetchSubscriberCount(env.YOUTUBE_API_KEY, channel, AbortSignal.timeout(8000));
      if (cache.size >= MAX_CACHED) cache.clear();
      cache.set(key, { count, at: Date.now() });
      return reply({ count });
    } catch (error) {
      // Only our own messages are passed on, so nothing about the key can leak.
      const message = error instanceof YouTubeError ? error.message : 'Could not reach YouTube.';
      return reply({ error: message }, 502);
    }
  },
};
