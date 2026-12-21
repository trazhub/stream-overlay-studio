/**
 * The desktop app (a Tauri shell, see src-tauri/) gives the Studio one extra ability: keeping the OBS
 * password in Windows Credential Manager. This file is the only place the page talks to it.
 *
 * In a normal browser none of this exists, and the password stays in memory only.
 */

/** The one secret the app will keep. The app itself refuses any other name. */
const OBS_PASSWORD_KEY = 'obs-password';

export interface DesktopBridge {
  secrets: {
    /** The saved OBS password, or null if none is saved. */
    get: () => Promise<string | null>;
    set: (password: string) => Promise<void>;
    remove: () => Promise<void>;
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
  return {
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
