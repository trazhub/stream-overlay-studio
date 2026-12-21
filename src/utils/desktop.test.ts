import { describe, expect, it, vi } from 'vitest';
import { overlayBase, DEPLOYED_OVERLAY_HOST } from '../config/overlays';
import {
  forgetPassword,
  getDesktopBridge,
  readRememberPreference,
  rememberPassword,
  restoreSavedPassword,
  writeRememberPreference,
  type DesktopBridge,
} from './desktop';

const withInvoke = (invoke: unknown) => ({ __TAURI__: { core: { invoke } } });

describe('getDesktopBridge', () => {
  it('is absent in a normal browser', () => {
    expect(getDesktopBridge({})).toBeNull();
    expect(getDesktopBridge({ __TAURI__: {} })).toBeNull();
    expect(getDesktopBridge({ __TAURI__: { core: { invoke: 'nope' } } })).toBeNull();
  });

  it('is present inside the desktop app', () => {
    expect(getDesktopBridge(withInvoke(vi.fn()))).not.toBeNull();
  });

  it('asks the app for exactly one named secret', async () => {
    const invoke = vi.fn(async () => 'saved');
    const bridge = getDesktopBridge(withInvoke(invoke))!;
    await expect(bridge.secrets.get()).resolves.toBe('saved');
    expect(invoke).toHaveBeenCalledWith('secret_get', { key: 'obs-password' });
    await bridge.secrets.set('pw');
    expect(invoke).toHaveBeenCalledWith('secret_set', { key: 'obs-password', value: 'pw' });
    await bridge.secrets.remove();
    expect(invoke).toHaveBeenCalledWith('secret_delete', { key: 'obs-password' });
  });

  it('treats a missing or odd answer as nothing saved', async () => {
    for (const answer of [null, undefined, 5, { a: 1 }]) {
      const bridge = getDesktopBridge(withInvoke(vi.fn(async () => answer)))!;
      await expect(bridge.secrets.get()).resolves.toBeNull();
    }
  });

  it('fails with a plain message that never repeats the password', async () => {
    const invoke = vi.fn(async () => {
      throw new Error('boom hunter2');
    });
    const bridge = getDesktopBridge(withInvoke(invoke))!;
    const error = await bridge.secrets.set('hunter2').then(
      () => new Error('did not fail'),
      (e: unknown) => e as Error,
    );
    expect(error).toBeInstanceOf(Error);
    expect(error.message).not.toContain('hunter2');
  });
});

const fakeBridge = (over: Partial<DesktopBridge['secrets']> = {}): DesktopBridge => ({
  secrets: { get: vi.fn(async () => null), set: vi.fn(async () => {}), remove: vi.fn(async () => {}), ...over },
});

describe('saved OBS password helpers', () => {
  it('restores a saved password', async () => {
    expect(await restoreSavedPassword(fakeBridge({ get: async () => 'pw' }))).toBe('pw');
  });

  it('treats nothing saved, an empty value, or a failure as no password', async () => {
    expect(await restoreSavedPassword(fakeBridge())).toBeNull();
    expect(await restoreSavedPassword(fakeBridge({ get: async () => '' }))).toBeNull();
    expect(
      await restoreSavedPassword(
        fakeBridge({
          get: async () => {
            throw new Error('locked');
          },
        }),
      ),
    ).toBeNull();
  });

  it('reports whether remembering worked', async () => {
    const ok = fakeBridge();
    expect(await rememberPassword(ok, 'pw')).toBe(true);
    expect(ok.secrets.set).toHaveBeenCalledWith('pw');
    const bad = fakeBridge({
      set: async () => {
        throw new Error('no');
      },
    });
    expect(await rememberPassword(bad, 'pw')).toBe(false);
  });

  it('never saves an empty password', async () => {
    const bridge = fakeBridge();
    expect(await rememberPassword(bridge, '')).toBe(false);
    expect(bridge.secrets.set).not.toHaveBeenCalled();
  });

  it('forgets without throwing, even when the store refuses', async () => {
    const bridge = fakeBridge({
      remove: async () => {
        throw new Error('no');
      },
    });
    await expect(forgetPassword(bridge)).resolves.toBeUndefined();
  });
});

describe('remember preference', () => {
  const store = (initial?: string) => {
    const data = new Map<string, string>(initial === undefined ? [] : [['overlay-studio:obs-remember', initial]]);
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      data,
    };
  };

  it('is on by default, because the user chose the secure desktop app', () => {
    expect(readRememberPreference(store())).toBe(true);
  });

  it('keeps an explicit choice, and ignores junk', () => {
    expect(readRememberPreference(store('0'))).toBe(false);
    expect(readRememberPreference(store('1'))).toBe(true);
    expect(readRememberPreference(store('maybe'))).toBe(true);
  });

  it('stores only a yes or no, never a password', () => {
    const s = store();
    writeRememberPreference(false, s);
    expect(s.data.get('overlay-studio:obs-remember')).toBe('0');
    writeRememberPreference(true, s);
    expect(s.data.get('overlay-studio:obs-remember')).toBe('1');
  });

  it('survives storage that throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readRememberPreference(broken)).toBe(true);
    expect(() => writeRememberPreference(false, broken)).not.toThrow();
  });
});

describe('overlayBase', () => {
  it('uses the page itself in a browser, so the URL matches where the Studio is served', () => {
    expect(overlayBase(false, 'https://studio.example.test/studio.html')).toBe('https://studio.example.test/studio.html');
  });

  it('uses the public site in the desktop app, because OBS cannot open the app’s private address', () => {
    expect(overlayBase(true, 'https://tauri.localhost/studio.html')).toBe(DEPLOYED_OVERLAY_HOST);
  });

  it('honours a custom host for people who run their own copy', () => {
    expect(overlayBase(true, 'https://tauri.localhost/studio.html', 'https://mine.example/overlays/')).toBe('https://mine.example/overlays/');
  });

  it('ignores an override that is not an http(s) address', () => {
    for (const bad of ['javascript:alert(1)', 'file:///C:/x', 'not a url', '']) {
      expect(overlayBase(true, 'https://tauri.localhost/', bad)).toBe(DEPLOYED_OVERLAY_HOST);
    }
  });
});

describe('getDesktopBridge outside a page', () => {
  it('returns null instead of throwing when there is no window at all', () => {
    expect(typeof window).toBe('undefined');
    expect(getDesktopBridge()).toBeNull();
  });
});
