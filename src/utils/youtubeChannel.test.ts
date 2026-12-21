import { describe, expect, it, vi } from 'vitest';
import { fetchChannelIdentity, verifyExpected, type ChannelIdentity } from './youtubeChannel';

const signal = new AbortController().signal;
const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
const item = (id: string | undefined, title?: string, customUrl?: string) => ({
  ...(id ? { id } : {}),
  snippet: { ...(title === undefined ? {} : { title }), ...(customUrl === undefined ? {} : { customUrl }) },
});

describe('fetchChannelIdentity', () => {
  it('asks for the signed-in channel only, with the token in a header and never in the URL', async () => {
    const fetchImpl = reply({ items: [item('UC1', 'Void3dTraz', '@void3dtraz')] });
    await fetchChannelIdentity('secret-token', signal, fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('https://www.googleapis.com/youtube/v3/channels?');
    expect(url).toContain('mine=true');
    expect(url).toContain('part=snippet');
    expect(url).not.toContain('secret-token');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-token');
  });

  it('returns the one channel with its name, handle and ID', async () => {
    const result = await fetchChannelIdentity('t', signal, reply({ items: [item('UC1', 'Void3dTraz', '@void3dtraz')] }));
    expect(result).toEqual({ kind: 'ok', channel: { id: 'UC1', title: 'Void3dTraz', handle: '@void3dtraz' } });
  });

  it('adds the @ to a handle that comes without one', async () => {
    const result = await fetchChannelIdentity('t', signal, reply({ items: [item('UC1', 'A', 'void3dtraz')] }));
    expect(result.kind === 'ok' && result.channel.handle).toBe('@void3dtraz');
  });

  it('falls back to the ID when the name is missing, and leaves the handle empty', async () => {
    const result = await fetchChannelIdentity('t', signal, reply({ items: [item('UC1')] }));
    expect(result).toEqual({ kind: 'ok', channel: { id: 'UC1', title: 'UC1', handle: '' } });
  });

  it.each([[{}], [{ items: [] }], [{ items: [item(undefined, 'No id')] }]])('reports no channel for %j', async (body) => {
    expect(await fetchChannelIdentity('t', signal, reply(body))).toEqual({ kind: 'none' });
  });

  it('reports more than one channel as ambiguous instead of picking one', async () => {
    const result = await fetchChannelIdentity('t', signal, reply({ items: [item('UC1', 'One'), item('UC2', 'Two')] }));
    expect(result.kind).toBe('ambiguous');
    expect(result.kind === 'ambiguous' && result.channels.map((c) => c.id)).toEqual(['UC1', 'UC2']);
  });

  it('removes control and direction characters from names', async () => {
    const result = await fetchChannelIdentity('t', signal, reply({ items: [item('UC1', 'Void\u202e3d\u0000Traz')] }));
    expect(result.kind === 'ok' && result.channel.title).toBe('Void3dTraz');
  });

  it.each([
    [401, 'auth'],
    [403, 'forbidden'],
    [500, 'transient'],
  ])('classifies HTTP %i as %s', async (status, kind) => {
    await expect(fetchChannelIdentity('t', signal, reply({}, status))).rejects.toMatchObject({ kind });
  });

  it('treats a dropped network and unreadable replies as temporary, without leaking the token', async () => {
    const down = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const error = await fetchChannelIdentity('secret-token', signal, down).catch((e: unknown) => e as Error);
    expect(error).toMatchObject({ kind: 'transient' });
    expect((error as Error).message).not.toContain('secret-token');
    const junk = vi.fn(async () => new Response('<html>', { status: 200 }));
    await expect(fetchChannelIdentity('t', signal, junk)).rejects.toMatchObject({ kind: 'transient' });
  });
});

describe('verifyExpected', () => {
  const one = (channel: Partial<{ id: string; title: string; handle: string }> = {}): ChannelIdentity => ({
    kind: 'ok',
    channel: { id: 'UC123', title: 'Void3dTraz', handle: '@void3dtraz', ...channel },
  });

  it('says nothing was asked when no expected channel is given', () => {
    expect(verifyExpected(one(), '')).toBe('unknown');
    expect(verifyExpected(one(), '   ')).toBe('unknown');
  });

  it.each(['@Void3dTraz', 'void3dtraz', ' @VOID3DTRAZ ', 'https://www.youtube.com/@Void3dTraz', 'youtube.com/@void3dtraz/videos', 'UC123'])(
    'matches %j by handle or channel ID',
    (expected) => {
      expect(verifyExpected(one(), expected)).toBe('match');
    },
  );

  it('flags a different channel as a mismatch', () => {
    expect(verifyExpected(one(), '@someoneelse')).toBe('mismatch');
    expect(verifyExpected(one(), 'UC999')).toBe('mismatch');
  });

  it('treats a name-only match as weak, because channel names are not unique', () => {
    expect(verifyExpected(one({ handle: '' }), 'Void3dTraz')).toBe('name-only');
  });

  it('cannot verify when there is no channel or more than one', () => {
    expect(verifyExpected({ kind: 'none' }, '@void3dtraz')).toBe('unverifiable');
    expect(verifyExpected({ kind: 'ambiguous', channels: [] }, '@void3dtraz')).toBe('unverifiable');
  });
});
