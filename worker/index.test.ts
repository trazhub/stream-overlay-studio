import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import relay, { __resetWorkerStateForTests } from './index';

const env = { YOUTUBE_API_KEY: 'SECRET', ALLOWED_ORIGIN: 'https://me.github.io' };
const ask = (
  channel: string,
  origin: string | null = env.ALLOWED_ORIGIN,
  settings: Parameters<typeof relay.fetch>[1] = env,
  headers: Record<string, string> = {},
) => {
  const reqHeaders: Record<string, string> = { ...headers };
  if (origin !== null) reqHeaders.Origin = origin;
  return relay.fetch(
    new Request(`https://relay.example/?channel=${encodeURIComponent(channel)}`, { headers: reqHeaders }),
    settings,
  );
};
const youtube = (body: object) => {
  const mock = vi.fn(async () => Response.json(body));
  vi.stubGlobal('fetch', mock);
  return mock;
};

beforeEach(() => __resetWorkerStateForTests());
afterEach(() => vi.unstubAllGlobals());

describe('YouTube relay', () => {
  it('returns the count and asks YouTube once per channel', async () => {
    const mock = youtube({ items: [{ statistics: { subscriberCount: '734' } }] });
    const first = await ask('@Cached');
    expect(await first.json()).toEqual({ count: 734 });
    expect(first.headers.get('Access-Control-Allow-Origin')).toBe(env.ALLOWED_ORIGIN);
    expect(first.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(first.headers.get('Cache-Control')).toBe('private, max-age=60');
    expect(await (await ask('@cached')).json()).toEqual({ count: 734 });
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('coalesces concurrent requests for the same channel into one upstream call', async () => {
    let resolveFetch!: (value: Response) => void;
    const mock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal('fetch', mock);
    const p1 = ask('@burst');
    const p2 = ask('@Burst');
    resolveFetch(Response.json({ items: [{ statistics: { subscriberCount: '999' } }] }));
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(await r1.json()).toEqual({ count: 999 });
    expect(await r2.json()).toEqual({ count: 999 });
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('refuses other websites and missing origins without calling YouTube', async () => {
    const mock = youtube({});
    expect((await ask('@someone', 'https://evil.example')).status).toBe(403);
    // Trailing commas or empty ALLOWED_ORIGIN must never allow an empty Origin header.
    expect((await ask('@someone', null, { ...env, ALLOWED_ORIGIN: 'https://me.github.io,' })).status).toBe(403);
    expect((await ask('@someone', '', { ...env, ALLOWED_ORIGIN: '' })).status).toBe(403);
    expect(mock).not.toHaveBeenCalled();
  });

  it('handles CORS preflight OPTIONS and rejects unsupported methods', async () => {
    const preflight = await relay.fetch(
      new Request('https://relay.example/', { method: 'OPTIONS', headers: { Origin: env.ALLOWED_ORIGIN } }),
      env,
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toBe('GET, OPTIONS');

    const post = await relay.fetch(
      new Request('https://relay.example/', { method: 'POST', headers: { Origin: env.ALLOWED_ORIGIN } }),
      env,
    );
    expect(post.status).toBe(405);
    expect(post.headers.get('Allow')).toBe('GET, OPTIONS');
  });

  it('accepts each origin in a list', async () => {
    const list = { ALLOWED_ORIGIN: 'https://a.example, https://b.example' };
    expect((await ask('@someone', 'https://b.example', list)).status).toBe(503);
    expect((await ask('@someone', 'https://c.example', list)).status).toBe(403);
  });

  it('says so while no key is set', async () => {
    const response = await ask('@someone', env.ALLOWED_ORIGIN, { ALLOWED_ORIGIN: env.ALLOWED_ORIGIN });
    expect(response.status).toBe(503);
  });

  it('rejects a bad handle or unknown platform', async () => {
    expect((await ask('two words')).status).toBe(400);
    const badPlatform = await relay.fetch(
      new Request('https://relay.example/?platform=myspace&channel=tom', { headers: { Origin: env.ALLOWED_ORIGIN } }),
      env,
    );
    expect(badPlatform.status).toBe(400);
  });

  it('remembers a failed lookup, so repeating it spends no quota', async () => {
    const mock = youtube({ items: [] });
    const first = await ask('@nobody');
    const second = await ask('@nobody');
    expect([first.status, second.status]).toEqual([502, 502]);
    expect(await second.json()).toEqual(await first.json());
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('shares one rate limit across an IPv6 /64', async () => {
    youtube({ items: [{ statistics: { subscriberCount: '1' } }] });
    const from = (ip: string) => ask('@six', env.ALLOWED_ORIGIN, env, { 'CF-Connecting-IP': ip });
    for (let i = 1; i <= 30; i++) expect((await from(`2001:db8:1:2::${i.toString(16)}`)).status).toBe(200);
    expect((await from('2001:db8:1:2:ffff::1')).status).toBe(429);
    expect((await from('2001:db8:1:3::1')).status).toBe(200);
  });

  it('caps how many YouTube lookups one address can cause in a day', async () => {
    vi.useFakeTimers();
    const mock = youtube({ items: [{ statistics: { subscriberCount: '5' } }] });
    const from = (channel: string) => ask(channel, env.ALLOWED_ORIGIN, env, { 'CF-Connecting-IP': '203.0.113.20' });
    for (let i = 0; i < 500; i++) {
      // Stay under the per-minute limit.
      if (i % 30 === 0) vi.advanceTimersByTime(61_000);
      expect((await from(`@channel${i}`)).status).toBe(200);
    }
    vi.advanceTimersByTime(61_000);
    expect((await from('@onemore')).status).toBe(429);
    expect(mock).toHaveBeenCalledTimes(500);
    // An answer already cached costs no quota, so it is still served.
    expect((await from('@channel499')).status).toBe(200);
    vi.useRealTimers();
  });

  it('rate-limits repeated requests from the same IP', async () => {
    youtube({ items: [{ statistics: { subscriberCount: '100' } }] });
    for (let i = 0; i < 30; i++) {
      const res = await ask('@limited', env.ALLOWED_ORIGIN, env, { 'CF-Connecting-IP': '203.0.113.9' });
      expect(res.status).toBe(200);
    }
    const blocked = await ask('@limited', env.ALLOWED_ORIGIN, env, { 'CF-Connecting-IP': '203.0.113.9' });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    // Another IP is unaffected.
    const other = await ask('@limited', env.ALLOWED_ORIGIN, env, { 'CF-Connecting-IP': '203.0.113.10' });
    expect(other.status).toBe(200);
  });

  it('gets a Kick count, reusing the app token', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const url = String(input);
      calls.push(url);
      return url.includes('oauth/token')
        ? Response.json({ access_token: 'T', expires_in: 3600 })
        : Response.json({ data: url.includes('nobody') ? [] : [{ active_subscribers_count: 433 }] });
    });
    const kick = (name: string) =>
      relay.fetch(
        new Request(`https://relay.example/?platform=kick&channel=${name}`, { headers: { Origin: env.ALLOWED_ORIGIN } }),
        { ...env, KICK_CLIENT_ID: 'id', KICK_CLIENT_SECRET: 'KICKSECRET' },
      );
    expect(await (await kick('xQc')).json()).toEqual({ count: 433 });
    expect(await (await kick('nobody')).json()).toEqual({ error: 'No Kick channel found with that name.' });
    expect(calls.filter((url) => url.includes('oauth/token'))).toHaveLength(1);
  });

  it('says so while Kick has no credentials', async () => {
    const request = new Request('https://relay.example/?platform=kick&channel=xqc', {
      headers: { Origin: env.ALLOWED_ORIGIN },
    });
    expect((await relay.fetch(request, env)).status).toBe(503);
  });

  it('reports health and configured services without calling upstream APIs', async () => {
    const mock = youtube({});
    const res = await relay.fetch(
      new Request('https://relay.example/health', { headers: { Origin: env.ALLOWED_ORIGIN } }),
      env,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = (await res.json()) as { status: string; services: { youtube: { configured: boolean }; kick: { configured: boolean } } };
    expect(body.status).toBe('ok');
    expect(body.services).toEqual({ youtube: { configured: true }, kick: { configured: false } });
    expect(mock).not.toHaveBeenCalled();
  });

  it('never puts the key in an error', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('failed: https://googleapis.com/?key=SECRET');
    });
    const body = await (await ask('@broken')).text();
    expect(body).toContain('Could not reach the platform');
    expect(body).not.toContain('SECRET');
  });
});

describe('deployed origin list (worker/wrangler.toml)', () => {
  // The relay refuses any website that is not listed, and the browser then reports "Could not reach the relay".
  // The desktop app runs at https://tauri.localhost, so it has to be listed or its counts silently fail.
  const configured = () => {
    const toml = readFileSync(new URL('./wrangler.toml', import.meta.url), 'utf8');
    const line = /^ALLOWED_ORIGIN\s*=\s*"([^"]*)"/m.exec(toml)?.[1] ?? '';
    return line.split(',').map((o) => o.trim()).filter(Boolean);
  };

  it.each([
    ['the web Studio', 'https://studio.voxelport.in'],
    ['the desktop app', 'https://tauri.localhost'],
  ])('lets %s use the relay', async (_name, origin) => {
    const deployed = { YOUTUBE_API_KEY: 'SECRET', ALLOWED_ORIGIN: configured().join(',') };
    expect(configured()).toContain(origin);
    youtube({ items: [{ statistics: { subscriberCount: '1200' } }] });
    const response = await ask('@someone', origin, deployed);
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  });

  it('still refuses a website that is not listed', async () => {
    const deployed = { YOUTUBE_API_KEY: 'SECRET', ALLOWED_ORIGIN: configured().join(',') };
    youtube({ items: [{ statistics: { subscriberCount: '1' } }] });
    expect((await ask('@someone', 'https://evil.example', deployed)).status).toBe(403);
    expect((await ask('@someone', 'http://tauri.localhost', deployed)).status).toBe(403);
  });
});
