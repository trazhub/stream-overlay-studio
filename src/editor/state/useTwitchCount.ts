import { useCallback, useEffect, useState } from 'react';
import { TWITCH_CLIENT_ID } from '../../config/twitch';
import {
  authorizeUrl,
  fetchFollowerTotal,
  fetchSubscriberTotal,
  readRedirect,
  revokeToken,
  SUBSCRIBER_SCOPE,
  TwitchAuthError,
  validateToken,
} from '../../utils/twitch';

const TOKEN_KEY = 'overlay-studio:twitch-token';
const STATE_KEY = 'overlay-studio:twitch-state';
const POLL_MS = 60_000;
const VALIDATE_MS = 3_600_000;
const REQUEST_TIMEOUT_MS = 10_000;

function requestSignal(parent: AbortSignal): AbortSignal {
  return typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.any([parent, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
    : parent;
}

function randomState(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

let redirectError = '';

function stored(key: string, storage: () => Storage): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}

/** Call once before rendering: keeps the token and removes it from the address bar. */
export function consumeTwitchRedirect(): void {
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const hasOAuthParams = hash.has('access_token') || hash.has('error') || url.searchParams.has('error');
  const result = readRedirect(url, stored(STATE_KEY, () => sessionStorage));
  if (result) {
    try {
      sessionStorage.removeItem(STATE_KEY);
      if ('token' in result) localStorage.setItem(TOKEN_KEY, result.token);
      else redirectError = result.error;
    } catch {
      redirectError = 'Your browser blocked storage, so Twitch could not be connected.';
    }
  }
  // Always strip OAuth tokens/errors from the URL bar, even if the state check failed.
  if (result || hasOAuthParams) {
    window.history.replaceState(null, '', window.location.pathname);
  }
}

interface Result {
  login: string;
  count: number | null;
  /** null until the sign-in includes the subscriber permission. */
  subscribers: number | null;
  /** Why the subscriber total is missing. */
  subscriberError: string;
  canReadSubscribers: boolean;
  checkedAt: number | null;
  error: string;
}

export interface TwitchCount extends Result {
  connected: boolean;
  connect: (withSubscribers: boolean) => void;
  disconnect: () => void;
}

const empty = (error = ''): Result => ({
  login: '',
  count: null,
  subscribers: null,
  subscriberError: '',
  canReadSubscribers: false,
  checkedAt: null,
  error,
});

export function useTwitchCount(): TwitchCount {
  const [token, setToken] = useState(() => (TWITCH_CLIENT_ID ? stored(TOKEN_KEY, () => localStorage) : null));
  const [result, setResult] = useState(() => empty(redirectError));

  const forget = useCallback((error = '') => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Nothing stored.
    }
    setToken(null);
    setResult(empty(error));
  }, []);

  useEffect(() => {
    if (!token) return;
    const abort = new AbortController();
    let user: Awaited<ReturnType<typeof validateToken>> | null = null;
    let validatedAt = 0;
    const check = async () => {
      try {
        if (!user || Date.now() - validatedAt >= VALIDATE_MS) {
          user = await validateToken(token, requestSignal(abort.signal));
          validatedAt = Date.now();
        }
        const count = await fetchFollowerTotal(TWITCH_CLIENT_ID, token, user.user_id, requestSignal(abort.signal));
        const canReadSubscribers = user.scopes?.includes(SUBSCRIBER_SCOPE) ?? false;
        let subscribers: number | null = null;
        let subscriberError = '';
        if (canReadSubscribers) {
          try {
            subscribers = await fetchSubscriberTotal(TWITCH_CLIENT_ID, token, user.user_id, requestSignal(abort.signal));
          } catch (error) {
            if (error instanceof TwitchAuthError) throw error;
            // A timeout (DOMException) or dropped network (TypeError) says nothing about the channel.
            if (error instanceof DOMException || error instanceof TypeError) throw error;
            // Followers still work, for example on a channel that cannot have subscribers.
            subscriberError = 'Twitch did not give a subscriber count. Subscriptions need Affiliate or Partner.';
          }
        }
        if (abort.signal.aborted) return;
        const { login } = user;
        setResult({ login, count, subscribers, subscriberError, canReadSubscribers, checkedAt: Date.now(), error: '' });
      } catch (error) {
        if (abort.signal.aborted) return;
        if (error instanceof TwitchAuthError) forget(error.message);
        // The last good count stays on screen while a later check fails.
        else setResult((r) => ({ ...r, error: 'Could not get the count from Twitch. Trying again in a minute.' }));
      }
    };
    void check();
    const id = window.setInterval(() => void check(), POLL_MS);
    return () => {
      abort.abort();
      window.clearInterval(id);
    };
  }, [token, forget]);

  const connect = useCallback((withSubscribers: boolean) => {
    const state = randomState();
    try {
      sessionStorage.setItem(STATE_KEY, state);
    } catch {
      setResult(empty('Your browser blocked storage, so Twitch cannot be connected.'));
      return;
    }
    const redirectUri = new URL('studio.html', window.location.href).href;
    window.location.assign(authorizeUrl(TWITCH_CLIENT_ID, redirectUri, state, withSubscribers ? SUBSCRIBER_SCOPE : ''));
  }, []);

  const disconnect = useCallback(() => {
    if (token) revokeToken(TWITCH_CLIENT_ID, token);
    forget();
  }, [token, forget]);

  return { ...result, connected: token !== null, connect, disconnect };
}
