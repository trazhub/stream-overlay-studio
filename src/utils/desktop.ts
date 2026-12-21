/**
 * The desktop app (a Tauri shell, see src-tauri/) gives the Studio a few abilities a web page cannot have
 * safely: keeping the OBS password in Windows Credential Manager, signing in with Google in the computer's
 * default browser, and updating itself. This file is the only place the page talks to it.
 *
 * In a normal browser none of this exists, and the password stays in memory only.
 */

/** The one secret the app will keep. The app itself refuses any other name. */
const OBS_PASSWORD_KEY = 'obs-password';

export interface GoogleSignInResult {
  token: string;
  expiresInMs: number;
  scope: string;
}

/** A newer version of the app. */
export interface AppUpdate {
  version: string;
  /** The release page, with the notes. */
  notesUrl: string;
  size: number;
}

export interface DesktopBridge {
  secrets: {
    /** The saved OBS password, or null if none is saved. */
    get: () => Promise<string | null>;
    set: (password: string) => Promise<void>;
    remove: () => Promise<void>;
  };
  /** Opens the default browser to sign in with Google and resolves with the access token. */
  googleSignIn: () => Promise<GoogleSignInResult>;
  /** Stops a sign-in that is waiting for the browser. */
  cancelGoogleSignIn: () => Promise<void>;
  updates: {
    version: () => Promise<string>;
    /** The newest release above this one, or null. */
    check: () => Promise<AppUpdate | null>;
    /** Downloads, checks and installs the newest release, then restarts the app. */
    install: () => Promise<void>;
    /** Opens a page of this project on GitHub in the default browser. */
    openPage: (link: string) => Promise<void>;
  };
}

type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

interface TauriWindow {
  __TAURI__?: { core?: { invoke?: unknown } };
}

/** The desktop bridge if this page is running inside the app, otherwise null. */
export function getDesktopBridge(
  win: TauriWindow = typeof window === 'undefined' ? {} : (window as unknown as TauriWindow),
): DesktopBridge | null {
  const invoke = win.__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') return null;
  const call = invoke as Invoke;
  // Failures are reported in plain words. The underlying error is dropped so a password can never end up in it.
  const safely = async (command: string, args: Record<string, unknown>): Promise<unknown> => {
    try {
      return await call(command, args);
    } catch {
      throw new Error('The desktop app could not use Windows secure storage.');
    }
  };
  // For the sign-in and updates the app answers in plain words that are safe to show. Anything else is replaced.
  const plain = async (command: string, args: Record<string, unknown> | undefined, fallback: string): Promise<unknown> => {
    try {
      return await call(command, args);
    } catch (error) {
      throw new Error(typeof error === 'string' && error ? error : fallback);
    }
  };
  return {
    googleSignIn: async () => {
      const answer = (await plain('google_sign_in', undefined, 'Google sign-in could not start.')) as {
        access_token?: unknown;
        expires_in?: unknown;
        scope?: unknown;
      } | null;
      const { access_token: token, expires_in: seconds, scope } = answer ?? {};
      if (typeof token !== 'string' || !token || typeof seconds !== 'number' || !(seconds > 0) || typeof scope !== 'string') {
        throw new Error('Google sign-in did not give a usable answer.');
      }
      return { token, expiresInMs: seconds * 1000, scope };
    },
    cancelGoogleSignIn: async () => void (await plain('google_sign_in_cancel', undefined, 'Could not cancel.')),
    updates: {
      version: async () => {
        const v = await plain('app_version', undefined, 'Could not read the version.');
        return typeof v === 'string' ? v : '';
      },
      check: async () => {
        const answer = (await plain('check_for_update', undefined, 'Could not check for updates.')) as {
          version?: unknown;
          notes_url?: unknown;
          size?: unknown;
        } | null;
        if (!answer || typeof answer.version !== 'string' || !answer.version) return null;
        return {
          version: answer.version,
          notesUrl: typeof answer.notes_url === 'string' ? answer.notes_url : '',
          size: typeof answer.size === 'number' ? answer.size : 0,
        };
      },
      install: async () => void (await plain('install_update', undefined, 'The update could not be installed.')),
      openPage: async (link) => void (await plain('open_project_page', { link }, 'Could not open the page.')),
    },
    secrets: {
      get: async () => {
        const value = await safely('secret_get', { key: OBS_PASSWORD_KEY });
        return typeof value === 'string' ? value : null;
      },
      set: async (password) => void (await safely('secret_set', { key: OBS_PASSWORD_KEY, value: password })),
      remove: async () => void (await safely('secret_delete', { key: OBS_PASSWORD_KEY })),
    },
  };
}

/** A saved password, if there is one. A failure counts as nothing saved. */
export async function restoreSavedPassword(bridge: DesktopBridge): Promise<string | null> {
  try {
    const password = await bridge.secrets.get();
    return password ? password : null;
  } catch {
    return null;
  }
}

/** Saves the password. Returns whether it worked. */
export async function rememberPassword(bridge: DesktopBridge, password: string): Promise<boolean> {
  if (!password) return false;
  try {
    await bridge.secrets.set(password);
    return true;
  } catch {
    return false;
  }
}

export async function forgetPassword(bridge: DesktopBridge): Promise<void> {
  try {
    await bridge.secrets.remove();
  } catch {
    // Nothing more can be done from here. The user can still remove it in Windows Credential Manager.
  }
}

const REMEMBER_KEY = 'overlay-studio:obs-remember';
const AUTO_UPDATE_KEY = 'overlay-studio:auto-update';

interface PreferenceStore {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

/** Whether to keep the OBS password. This is a yes or no only, never the password itself. On by default. */
export function readRememberPreference(store: Pick<PreferenceStore, 'getItem'> = localStorage): boolean {
  try {
    return store.getItem(REMEMBER_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeRememberPreference(remember: boolean, store: Pick<PreferenceStore, 'setItem'> = localStorage): void {
  try {
    store.setItem(REMEMBER_KEY, remember ? '1' : '0');
  } catch {
    // The choice just is not kept.
  }
}

/** Whether to look for a new version when the app starts. A yes or no only. On by default. */
export function readAutoUpdatePreference(store: Pick<PreferenceStore, 'getItem'> = localStorage): boolean {
  try {
    return store.getItem(AUTO_UPDATE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeAutoUpdatePreference(on: boolean, store: Pick<PreferenceStore, 'setItem'> = localStorage): void {
  try {
    store.setItem(AUTO_UPDATE_KEY, on ? '1' : '0');
  } catch {
    // The choice just is not kept.
  }
}

const LAST_CHECK_KEY = 'overlay-studio:last-update-check';

/** When the update check last ran, as a time in milliseconds. A time and nothing else. */
export function readLastUpdateCheck(store: Pick<PreferenceStore, 'getItem'> = localStorage): number | null {
  try {
    const text = store.getItem(LAST_CHECK_KEY);
    if (!text || !/^\d{1,16}$/.test(text)) return null;
    const value = Number(text);
    return Number.isSafeInteger(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeLastUpdateCheck(time: number, store: Pick<PreferenceStore, 'setItem'> = localStorage): void {
  try {
    store.setItem(LAST_CHECK_KEY, String(Math.floor(time)));
  } catch {
    // The check just runs again next time.
  }
}
