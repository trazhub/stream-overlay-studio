import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { YOUTUBE_ALERTS_CLIENT_ID } from '../../config/youtubeAlerts';
import { getDesktopBridge } from '../../utils/desktop';
import { loadGoogleSignIn, obtainAccessToken, revokeToken } from '../../utils/googleSignIn';
import { ALERT_EVENT, alertEventData, type AlertPayload } from '../../utils/subscriberAlert';
import { fetchChannelIdentity, type ChannelIdentity } from '../../utils/youtubeChannel';
import {
  fetchRecentSubscribers,
  startSubscriberPoller,
  SubscriberApiError,
  type PollerStatus,
  type Subscriber,
} from '../../utils/youtubeSubscribers';

const REQUEST_TIMEOUT_MS = 10_000;
/** Waits between tries when the channel check fails for a temporary reason. */
const IDENTITY_RETRY_MS = [10_000, 30_000];

/** Which channel the sign-in belongs to. Only ever holds public channel details, never the token. */
export type IdentityView =
  | { state: 'idle' }
  | { state: 'checking' }
  /** The check kept failing for a temporary reason, so the channel is not confirmed. */
  | { state: 'unverified' }
  | { state: 'done'; identity: ChannelIdentity };

export type AlertStatus = 'off' | 'connecting' | 'watching' | 'retrying' | 'error';

export interface SubscriberAlerts {
  configured: boolean;
  /** In the desktop app, Google sign-in happens in the computer's default browser. */
  viaBrowser: boolean;
  status: AlertStatus;
  error: string;
  checkedAt: number | null;
  /** Alerts found while OBS was not connected, so they never reached the overlay. */
  missed: number;
  /** Alerts sent to OBS since connecting. */
  sent: number;
  /** The channel the granted token resolves to. */
  identity: IdentityView;
  /** What the user typed as the channel they expect (kept in memory only). */
  expected: string;
  setExpected: (value: string) => void;
  connect: () => void;
  disconnect: () => void;
  /** Sends a made-up alert to OBS. Needs no YouTube sign-in. */
  sendTest: () => boolean;
}

/** Sends one alert to every alert-type overlay. True if at least one was handed to OBS. */
function broadcast(
  { liveIds, emit }: { liveIds: readonly string[]; emit: (name: string, data: Record<string, string>) => boolean },
  alert: AlertPayload,
): boolean {
  let delivered = false;
  for (const id of liveIds) if (emit(ALERT_EVENT, alertEventData(id, alert))) delivered = true;
  return delivered;
}

function requestSignal(parent: AbortSignal): AbortSignal {
  return typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.any([parent, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
    : parent;
}

/**
 * Watches the signed-in channel for new public subscribers and raises an alert in OBS for each.
 * The access token lives only in this hook's memory: never in storage, a URL, a log or OBS.
 */
export function useSubscriberAlerts(
  liveIds: readonly string[],
  emit: (eventName: string, eventData: Record<string, string>) => boolean,
): SubscriberAlerts {
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<AlertStatus>('off');
  const [error, setError] = useState('');
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [missed, setMissed] = useState(0);
  const [sent, setSent] = useState(0);
  const [identity, setIdentity] = useState<IdentityView>({ state: 'idle' });
  const [expected, setExpected] = useState('');
  // The poller outlives re-renders, so it reads the latest values from here.
  const latest = useRef({ liveIds, emit });
  latest.current = { liveIds, emit };
  // Only the desktop app has this. It signs in through the default browser, because Google often refuses
  // sign-in inside an embedded window.
  const bridge = useMemo(() => getDesktopBridge(), []);
  const expiry = useRef(0);
  const attempt = useRef(0);

  const deliver = useCallback((subscriber: Subscriber) => {
    if (broadcast(latest.current, subscriber)) setSent((n) => n + 1);
    else setMissed((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!token) return;
    const stop = startSubscriberPoller({
      token,
      fetchSubscribers: (t, signal) => fetchRecentSubscribers(t, requestSignal(signal)),
      onAlert: deliver,
      onStatus: (s: PollerStatus) => {
        setStatus(s.state);
        setError(s.error);
        setCheckedAt(s.checkedAt);
      },
      onAuthLost: (message) => {
        setToken(null);
        setStatus('error');
        setError(message);
      },
    });
    // Google tokens last about an hour. Stop cleanly instead of failing on every poll.
    const wait = expiry.current - Date.now();
    const expire = window.setTimeout(() => {
      setToken(null);
      setStatus('error');
      setError('YouTube access expired after an hour. Connect again to keep watching.');
    }, Math.max(0, wait));
    return () => {
      stop();
      window.clearTimeout(expire);
    };
  }, [token, deliver]);

  // Ask YouTube which channel this token belongs to. Failing to find out never stops the alerts.
  useEffect(() => {
    if (!token) {
      setIdentity({ state: 'idle' });
      return;
    }
    const abort = new AbortController();
    let timer = 0;
    setIdentity({ state: 'checking' });
    const check = (tries: number) => {
      fetchChannelIdentity(token, requestSignal(abort.signal)).then(
        (result) => {
          if (!abort.signal.aborted) setIdentity({ state: 'done', identity: result });
        },
        (error: unknown) => {
          if (abort.signal.aborted) return;
          if (error instanceof SubscriberApiError && (error.kind === 'auth' || error.kind === 'forbidden')) {
            setToken(null);
            setStatus('error');
            setError(error.message);
          } else if (tries < IDENTITY_RETRY_MS.length) {
            timer = window.setTimeout(() => check(tries + 1), IDENTITY_RETRY_MS[tries]);
          } else {
            setIdentity({ state: 'unverified' });
          }
        },
      );
    };
    check(0);
    return () => {
      abort.abort();
      window.clearTimeout(timer);
    };
  }, [token]);

  const connect = useCallback(() => {
    if (!YOUTUBE_ALERTS_CLIENT_ID) return;
    const mine = ++attempt.current;
    setStatus('connecting');
    setError('');
    setMissed(0);
    setSent(0);
    setCheckedAt(null);
    obtainAccessToken({ bridge, clientId: YOUTUBE_ALERTS_CLIENT_ID })
      .then(({ token: next, expiresInMs }) => {
        if (attempt.current !== mine) return;
        expiry.current = Date.now() + (expiresInMs || 3_600_000);
        setToken(next);
      })
      .catch((e: unknown) => {
        if (attempt.current !== mine) return;
        setStatus('error');
        setError(e instanceof Error ? e.message : 'Could not connect YouTube.');
      });
  }, [bridge]);

  const disconnect = useCallback(() => {
    attempt.current += 1;
    // A sign-in still waiting in the browser is stopped, so a late answer cannot connect anything.
    if (bridge) void bridge.cancelGoogleSignIn().catch(() => {});
    const old = token;
    setToken(null);
    setStatus('off');
    setError('');
    setCheckedAt(null);
    if (old) void loadGoogleSignIn().then((oauth2) => revokeToken(oauth2, old)).catch(() => {});
  }, [token, bridge]);

  const sendTest = useCallback(() => {
    // Marked as a test, so overlays tag it and it is never mistaken for a real subscriber.
    return broadcast(latest.current, { id: `test-${Date.now()}`, name: 'Test Subscriber', mock: true });
  }, []);

  return {
    configured: Boolean(YOUTUBE_ALERTS_CLIENT_ID),
    viaBrowser: bridge !== null,
    status,
    error,
    checkedAt,
    missed,
    sent,
    identity,
    expected,
    setExpected,
    connect,
    disconnect,
    sendTest,
  };
}
