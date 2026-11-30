import { afterEach, describe, expect, it, vi } from 'vitest';
import relay from './index';

const env = { YOUTUBE_API_KEY: 'SECRET', ALLOWED_ORIGIN: 'https://me.github.io' };
const ask = (channel: string, origin = env.ALLOWED_ORIGIN, settings: Parameters<typeof relay.fetch>[1] = env) =>
  relay.fetch(
    new Request(`https://relay.example/?channel=${encodeURIComponent(channel)}`, { headers: { Origin: origin } }),
    settings,
  );
const youtube = (body: object) => {
  const mock = vi.fn(async () => Response.json(body));
  vi.stubGlobal('fetch', mock);
  return mock;
};

afterEach(() => vi.unstubAllGlobals());

describe('YouTube relay', () => {
  it('returns the count and asks YouTube once per channel', async () => {
    const mock = youtube({ items: [{ statistics: { subscriberCount: '734' } }] });
    const first = await ask('@Cached');
    expect(await first.json()).toEqual({ count: 734 });
    expect(first.headers.get('Access-Control-Allow-Origin')).toBe(env.ALLOWED_ORIGIN);
    expect(await (await ask('@cached')).json()).toEqual({ count: 734 });
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('refuses other websites without calling YouTube', async () => {
    const mock = youtube({});
    expect((await ask('@someone', 'https://evil.example')).status).toBe(403);
    expect(mock).not.toHaveBeenCalled();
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

  it('rejects a bad handle', async () => {
    expect((await ask('two words')).status).toBe(400);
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

  it('never puts the key in an error', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('failed: https://googleapis.com/?key=SECRET');
    });
    const body = await (await ask('@broken')).text();
    expect(body).toContain('Could not reach the platform');
    expect(body).not.toContain('SECRET');
  });
});
