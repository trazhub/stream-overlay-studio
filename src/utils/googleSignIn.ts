/**
 * Google Identity Services "token model" sign-in, for a static app with no backend and no client secret.
 * The token goes straight from Google's popup to a callback: it is never placed in a URL or in storage.
 */
import type { DesktopBridge } from './desktop';
import { YT_SUBSCRIBER_SCOPE } from './youtubeSubscribers';

interface TokenResponse {
  access_token?: string;
  expires_in?: string | number;
  scope?: string;
  error?: string;
}

export interface GisOauth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback: (error: { type: string }) => void;
  }) => { requestAccessToken: (overrides?: { prompt?: string }) => void };
  revoke: (token: string, done: () => void) => void;
}

const GIS_SRC = 'https://accounts.google.com/gsi/client';
let loading: Promise<GisOauth2> | null = null;

/** Loads Google's sign-in script on first use, so nothing is fetched unless the user connects. */
export function loadGoogleSignIn(): Promise<GisOauth2> {
  const existing = (globalThis as { google?: { accounts?: { oauth2?: GisOauth2 } } }).google?.accounts?.oauth2;
  if (existing) return Promise.resolve(existing);
  loading ??= new Promise<GisOauth2>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => {
      const oauth2 = (globalThis as { google?: { accounts?: { oauth2?: GisOauth2 } } }).google?.accounts?.oauth2;
      if (oauth2) resolve(oauth2);
      else reject(new Error('Google sign-in did not load.'));
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Could not load Google sign-in. Check your connection or ad blocker.'));
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** Opens Google's consent popup. Must be called from a click. */
export function requestToken(
  oauth2: GisOauth2,
  clientId: string,
): Promise<{ token: string; expiresInMs: number; scope: string }> {
  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: YT_SUBSCRIBER_SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error('YouTube access was not allowed. Nothing was connected.'));
        } else if (!response.scope?.split(' ').includes(YT_SUBSCRIBER_SCOPE)) {
          reject(new Error('The read-only YouTube permission was not granted.'));
        } else {
          resolve({
            token: response.access_token,
            expiresInMs: Math.max(0, Number(response.expires_in) || 0) * 1000,
            scope: response.scope,
          });
        }
      },
      error_callback: (error) => {
        reject(
          new Error(
            error.type === 'popup_closed'
              ? 'The Google window was closed before finishing.'
              : 'Google sign-in could not open. Allow pop-ups for this site and try again.',
          ),
        );
      },
    });
    client.requestAccessToken();
  });
}

/** Tells Google the token is no longer wanted. */
export function revokeToken(oauth2: GisOauth2, token: string): Promise<void> {
  return new Promise((resolve) => oauth2.revoke(token, () => resolve()));
}

interface ObtainOptions {
  /** Present inside the desktop app. */
  bridge: DesktopBridge | null;
  /** The Google client ID. Only the browser pop-up uses it; the sign-in page the app opens has its own copy. */
  clientId: string;
  /** How to load Google's script. A parameter so tests need no network. */
  load?: () => Promise<GisOauth2>;
}

/**
 * Gets a read-only YouTube access token. In the desktop app that happens in the computer's default browser,
 * because Google often refuses sign-in inside an embedded window. In a browser it is Google's own pop-up.
 */
export async function obtainAccessToken({ bridge, clientId, load = loadGoogleSignIn }: ObtainOptions): Promise<{ token: string; expiresInMs: number; scope: string }> {
  if (bridge) {
    const result = await bridge.googleSignIn();
    // Never trust the page that did the sign-in to have asked for the right thing.
    if (!result.scope.split(' ').includes(YT_SUBSCRIBER_SCOPE)) {
      throw new Error('The read-only YouTube permission was not granted.');
    }
    return result;
  }
  return requestToken(await load(), clientId);
}
