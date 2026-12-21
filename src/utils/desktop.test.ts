import { describe, expect, it, vi } from 'vitest';
import { overlayBase, DEPLOYED_OVERLAY_HOST } from '../config/overlays';
import {
  forgetPassword,
  getDesktopBridge,
  readAutoUpdatePreference,
  readLastUpdateCheck,
  writeAutoUpdatePreference,
  writeLastUpdateCheck,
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

export const fakeBridge = (over: Partial<DesktopBridge['secrets']> = {}): DesktopBridge => ({
  secrets: { get: vi.fn(async () => null), set: vi.fn(async () => {}), remove: vi.fn(async () => {}), ...over },
  googleSignIn: vi.fn(async () => ({ token: 't', expiresInMs: 1000, scope: 'https://www.googleapis.com/auth/youtube.readonly' })),
  cancelGoogleSignIn: vi.fn(async () => {}),
  updates: {
    version: vi.fn(async () => '0.1.0'),
    check: vi.fn(async () => null),
    install: vi.fn(async () => {}),
    openPage: vi.fn(async () => {}),
  },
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

describe('browser sign-in through the desktop app', () => {
  it('turns the answer from the app into a token with its lifetime in milliseconds', async () => {
    const invoke = vi.fn(async () => ({
      access_token: 'ya29.x',
      expires_in: 3599,
      scope: 'https://www.googleapis.com/auth/youtube.readonly',
    }));
    const bridge = getDesktopBridge(withInvoke(invoke))!;
    await expect(bridge.googleSignIn()).resolves.toEqual({
      token: 'ya29.x',
      expiresInMs: 3_599_000,
      scope: 'https://www.googleapis.com/auth/youtube.readonly',
    });
    expect(invoke).toHaveBeenCalledWith('google_sign_in', undefined);
  });

  it('refuses an answer that is not a usable token', async () => {
    for (const answer of [null, {}, { access_token: '', expires_in: 5, scope: 's' }, { access_token: 't', expires_in: 0, scope: 's' }, { access_token: 't', expires_in: 5 }, 'text']) {
      const bridge = getDesktopBridge(withInvoke(vi.fn(async () => answer)))!;
      await expect(bridge.googleSignIn()).rejects.toThrow();
    }
  });

  it('shows the plain-words reason from the app when the sign-in fails, never a raw error object', async () => {
    const withText = getDesktopBridge(withInvoke(vi.fn(async () => Promise.reject('The sign-in took too long. Try again.'))))!;
    await expect(withText.googleSignIn()).rejects.toThrow('The sign-in took too long. Try again.');
    const odd = getDesktopBridge(withInvoke(vi.fn(async () => Promise.reject({ weird: true }))))!;
    await expect(odd.googleSignIn()).rejects.toThrow(/Google sign-in/);
  });

  it('can cancel a sign-in that is waiting', async () => {
    const invoke = vi.fn(async () => undefined);
    await getDesktopBridge(withInvoke(invoke))!.cancelGoogleSignIn();
    expect(invoke).toHaveBeenCalledWith('google_sign_in_cancel', undefined);
  });

  it('never logs or returns the token when it fails', async () => {
    const bridge = getDesktopBridge(withInvoke(vi.fn(async () => ({ access_token: 'SECRET-TOKEN', expires_in: 0, scope: 's' }))))!;
    const error = await bridge.googleSignIn().then(
      () => new Error('did not fail'),
      (e: unknown) => e as Error,
    );
    expect(error.message).not.toContain('SECRET-TOKEN');
  });
});

describe('updates through the desktop app', () => {
  it('reads the version and asks for the newest release', async () => {
    const invoke = vi.fn(async (command: string) => {
      if (command === 'app_version') return '0.2.0';
      if (command === 'check_for_update') return { version: '0.3.0', notes_url: 'https://github.com/trazhub/stream-overlay-studio/releases/tag/desktop-v0.3.0', size: 3700000 };
      return undefined;
    });
    const { updates } = getDesktopBridge(withInvoke(invoke))!;
    await expect(updates.version()).resolves.toBe('0.2.0');
    await expect(updates.check()).resolves.toEqual({
      version: '0.3.0',
      notesUrl: 'https://github.com/trazhub/stream-overlay-studio/releases/tag/desktop-v0.3.0',
      size: 3_700_000,
    });
  });

  it('says there is no update when the app finds none, or sends something odd', async () => {
    for (const answer of [null, undefined, {}, { version: '' }, 'x']) {
      const { updates } = getDesktopBridge(withInvoke(vi.fn(async () => answer)))!;
      await expect(updates.check()).resolves.toBeNull();
    }
  });

  it('installs without passing any address, so the page cannot choose the file', async () => {
    const invoke = vi.fn(async () => undefined);
    await getDesktopBridge(withInvoke(invoke))!.updates.install();
    expect(invoke).toHaveBeenCalledWith('install_update', undefined);
  });

  it('opens only the page it is given through the app, which checks it again', async () => {
    const invoke = vi.fn(async () => undefined);
    await getDesktopBridge(withInvoke(invoke))!.updates.openPage('https://github.com/trazhub/stream-overlay-studio/releases');
    expect(invoke).toHaveBeenCalledWith('open_project_page', { link: 'https://github.com/trazhub/stream-overlay-studio/releases' });
  });

  it('passes on the plain reason from the app when an update fails', async () => {
    const invoke = vi.fn(async () => Promise.reject('The signature of the update is not valid, so it was not installed.'));
    await expect(getDesktopBridge(withInvoke(invoke))!.updates.install()).rejects.toThrow('is not valid');
  });
});

describe('automatic update check preference', () => {
  const store = (initial?: string) => {
    const data = new Map<string, string>(initial === undefined ? [] : [['overlay-studio:auto-update', initial]]);
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
  };

  it('checks automatically unless the person turned it off', () => {
    expect(readAutoUpdatePreference(store())).toBe(true);
    expect(readAutoUpdatePreference(store('0'))).toBe(false);
    expect(readAutoUpdatePreference(store('1'))).toBe(true);
    expect(readAutoUpdatePreference(store('junk'))).toBe(true);
  });

  it('remembers a yes or no only', () => {
    const s = store();
    writeAutoUpdatePreference(false, s);
    expect(s.data.get('overlay-studio:auto-update')).toBe('0');
  });

  it('survives storage that throws', () => {
    const broken = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(readAutoUpdatePreference(broken)).toBe(true);
    expect(() => writeAutoUpdatePreference(false, broken)).not.toThrow();
  });
});

describe('when the update check last ran', () => {
  const store = (initial?: string) => {
    const data = new Map<string, string>(initial === undefined ? [] : [['overlay-studio:last-update-check', initial]]);
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
  };

  it('remembers a time, and nothing else', () => {
    const s = store();
    expect(readLastUpdateCheck(s)).toBeNull();
    writeLastUpdateCheck(1_700_000_000_000, s);
    expect(s.data.get('overlay-studio:last-update-check')).toBe('1700000000000');
    expect(readLastUpdateCheck(s)).toBe(1_700_000_000_000);
  });

  it('ignores junk and survives storage that throws', () => {
    for (const junk of ['abc', '-5', '', 'NaN', '1e999']) expect(readLastUpdateCheck(store(junk))).toBeNull();
    const broken = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(readLastUpdateCheck(broken)).toBeNull();
    expect(() => writeLastUpdateCheck(5, broken)).not.toThrow();
  });
});
