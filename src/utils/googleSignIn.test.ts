import { describe, expect, it, vi } from 'vitest';
import { obtainAccessToken, requestToken, revokeToken, type GisOauth2 } from './googleSignIn';
import type { DesktopBridge } from './desktop';
import { YT_SUBSCRIBER_SCOPE } from './youtubeSubscribers';

type Config = {
  client_id: string;
  scope: string;
  callback: (r: Record<string, unknown>) => void;
  error_callback: (e: { type: string }) => void;
};

function fakeOauth2(respond: (config: Config) => void) {
  let config!: Config;
  const oauth2: GisOauth2 = {
    initTokenClient: vi.fn((c: Config) => {
      config = c;
      return { requestAccessToken: vi.fn(() => respond(config)) };
    }) as unknown as GisOauth2['initTokenClient'],
    revoke: vi.fn((_token: string, done: () => void) => done()),
  };
  return oauth2;
}

describe('requestToken', () => {
  it('asks only for the read-only YouTube scope and returns the token with its lifetime', async () => {
    const oauth2 = fakeOauth2((c) =>
      c.callback({ access_token: 'tok-123', expires_in: '3599', scope: YT_SUBSCRIBER_SCOPE }),
    );
    const result = await requestToken(oauth2, 'client-id.apps.googleusercontent.com');
    expect(result).toEqual({ token: 'tok-123', expiresInMs: 3_599_000, scope: YT_SUBSCRIBER_SCOPE });
    const config = vi.mocked(oauth2.initTokenClient).mock.calls[0]![0] as unknown as Config;
    expect(config.scope).toBe(YT_SUBSCRIBER_SCOPE);
    expect(config.client_id).toBe('client-id.apps.googleusercontent.com');
  });

  it('rejects when the user declines, without a token', async () => {
    const oauth2 = fakeOauth2((c) => c.callback({ error: 'access_denied' }));
    await expect(requestToken(oauth2, 'id')).rejects.toThrow(/not allowed|declined|cancel/i);
  });

  it('rejects when the popup is closed', async () => {
    const oauth2 = fakeOauth2((c) => c.error_callback({ type: 'popup_closed' }));
    await expect(requestToken(oauth2, 'id')).rejects.toThrow(/closed/i);
  });

  it('rejects a token that was not granted the YouTube scope', async () => {
    const oauth2 = fakeOauth2((c) => c.callback({ access_token: 'tok-secret', expires_in: 10, scope: 'email' }));
    const error = await requestToken(oauth2, 'id').then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(error).toBeInstanceOf(Error);
    expect(error?.message).not.toContain('tok-secret');
  });

  it('rejects a response with no token', async () => {
    const oauth2 = fakeOauth2((c) => c.callback({ scope: YT_SUBSCRIBER_SCOPE }));
    await expect(requestToken(oauth2, 'id')).rejects.toThrow();
  });
});

describe('revokeToken', () => {
  it('asks Google to revoke the token and resolves', async () => {
    const oauth2 = fakeOauth2(() => {});
    await expect(revokeToken(oauth2, 'tok')).resolves.toBeUndefined();
    expect(oauth2.revoke).toHaveBeenCalledWith('tok', expect.any(Function));
  });
});

describe('obtainAccessToken', () => {
  const bridgeWith = (googleSignIn: DesktopBridge['googleSignIn']) => ({ googleSignIn }) as unknown as DesktopBridge;

  it('uses the default browser through the desktop app, and never opens a pop-up', async () => {
    const googleSignIn = vi.fn(async () => ({ token: 'tok', expiresInMs: 1000, scope: YT_SUBSCRIBER_SCOPE }));
    const load = vi.fn();
    const result = await obtainAccessToken({ bridge: bridgeWith(googleSignIn), clientId: 'id', load });
    expect(result).toEqual({ token: 'tok', expiresInMs: 1000, scope: YT_SUBSCRIBER_SCOPE });
    expect(googleSignIn).toHaveBeenCalledTimes(1);
    expect(load).not.toHaveBeenCalled();
  });

  it('refuses a desktop token that lacks the read-only YouTube permission', async () => {
    const bridge = bridgeWith(async () => ({ token: 'SECRET', expiresInMs: 1000, scope: 'email' }));
    const error = await obtainAccessToken({ bridge, clientId: 'id' }).then(
      () => new Error('did not fail'),
      (e: unknown) => e as Error,
    );
    expect(error.message).toMatch(/permission/i);
    expect(error.message).not.toContain('SECRET');
  });

  it('passes on the plain reason when the browser sign-in fails or times out', async () => {
    const bridge = bridgeWith(async () => {
      throw new Error('The sign-in took too long. Try again.');
    });
    await expect(obtainAccessToken({ bridge, clientId: 'id' })).rejects.toThrow('took too long');
  });

  it('uses the Google pop-up in a normal browser', async () => {
    const oauth2 = fakeOauth2((c) => c.callback({ access_token: 'web', expires_in: '3600', scope: YT_SUBSCRIBER_SCOPE }));
    const result = await obtainAccessToken({ bridge: null, clientId: 'client-id', load: async () => oauth2 });
    expect(result.token).toBe('web');
    expect(vi.mocked(oauth2.initTokenClient).mock.calls[0]![0]).toMatchObject({ client_id: 'client-id' });
  });
});
