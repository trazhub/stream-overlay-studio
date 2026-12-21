import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GoalConfig } from '../../types/widget';
import { LIVE_EVENT } from '../../utils/liveGoal';
import {
  forgetPassword,
  getDesktopBridge,
  readRememberPreference,
  rememberPassword,
  restoreSavedPassword,
  writeRememberPreference,
} from '../../utils/desktop';
import { connectObs, ObsRequestError, type ObsConnection } from '../../utils/obsSocket';

/** Re-sent regularly so a reloaded or newly shown source catches up. */
const RESEND_MS = 3000;

export type ObsStatus = 'off' | 'connecting' | 'connected' | 'error';

export interface ObsLive {
  status: ObsStatus;
  error: string;
  connect: (password: string) => void;
  disconnect: () => void;
  /** Raises a window event in every OBS Browser Source. False if OBS is not connected. */
  emit: (eventName: string, eventData: Record<string, string>) => boolean;
  /** Sends a request to OBS and resolves with its answer. Rejects if OBS is not connected or refuses. */
  request: (requestType: string, requestData?: object) => Promise<Record<string, unknown>>;
  /** Only inside the desktop app: whether the password is kept in Windows Credential Manager. */
  desktop: { remember: boolean; setRemember: (remember: boolean) => void } | null;
}

export function useObsLive(goals: readonly GoalConfig[]): ObsLive {
  // The password lives only in this component's memory, so it ends with the tab. It is never saved,
  // and nothing from an earlier visit is read: after a reload the user types it again.
  const [password, setPassword] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<ObsStatus>('off');
  const [error, setError] = useState('');
  const connection = useRef<ObsConnection | null>(null);
  // Only the desktop app has this. In a browser the password never leaves this component's memory.
  const bridge = useMemo(() => getDesktopBridge(), []);
  const [remember, setRememberState] = useState(() => (bridge ? readRememberPreference() : false));
  const rememberRef = useRef(remember);
  rememberRef.current = remember;
  const passwordRef = useRef<string | null>(null);
  passwordRef.current = password;
  /** The password already in secure storage, so it is not written again on every reconnect. */
  const savedPassword = useRef<string | null>(null);

  useEffect(() => {
    if (password === null) return;
    let retryTimer = 0;
    const socket = connectObs(password, {
      onReady: () => {
        setStatus('connected');
        setError('');
        // A password that just worked is worth keeping. A wrong one never reaches this point.
        if (bridge && rememberRef.current && savedPassword.current !== password) {
          void rememberPassword(bridge, password).then((saved) => {
            if (saved) savedPassword.current = password;
          });
        }
      },
      onError: (message, retry) => {
        setStatus('error');
        setError(message);
        // OBS may simply not be running yet.
        if (retry) retryTimer = window.setTimeout(() => setAttempt((n) => n + 1), 5000);
      },
    });
    connection.current = socket;
    return () => {
      window.clearTimeout(retryTimer);
      connection.current = null;
      socket.close();
    };
  }, [password, attempt, bridge]);

  // In the desktop app, reconnect on launch with the saved password, so nothing has to be typed.
  useEffect(() => {
    if (!bridge || !remember) return;
    let cancelled = false;
    void restoreSavedPassword(bridge).then((saved) => {
      // Never override a password typed in the meantime.
      if (cancelled || !saved || passwordRef.current !== null) return;
      savedPassword.current = saved;
      setStatus('connecting');
      setPassword(saved);
      setAttempt((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
    // Runs once per launch: later changes to the choice are handled in setRemember.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge]);

  useEffect(() => {
    if (status !== 'connected') return;
    // Each overlay picks out its own goal by ID.
    const push = () => {
      for (const goal of goals) connection.current?.emit(LIVE_EVENT, { config: JSON.stringify(goal) });
    };
    // The short delay avoids sending half-typed numbers such as the "7" of "700".
    const first = window.setTimeout(push, 600);
    const repeat = window.setInterval(push, RESEND_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(repeat);
    };
  }, [goals, status]);

  const connect = useCallback((next: string) => {
    setStatus('connecting');
    setPassword(next);
    setAttempt((n) => n + 1);
  }, []);

  const disconnect = useCallback(() => {
    setPassword(null);
    setStatus('off');
    setError('');
    // Disconnecting is a clear choice to stop, so a saved password is forgotten too.
    savedPassword.current = null;
    if (bridge) void forgetPassword(bridge);
  }, [bridge]);

  const setRemember = useCallback(
    (next: boolean) => {
      setRememberState(next);
      if (!bridge) return;
      writeRememberPreference(next);
      if (!next) {
        savedPassword.current = null;
        void forgetPassword(bridge);
      } else if (passwordRef.current && connection.current) {
        const current = passwordRef.current;
        void rememberPassword(bridge, current).then((saved) => {
          if (saved) savedPassword.current = current;
        });
      }
    },
    [bridge],
  );

  const emit = useCallback(
    (eventName: string, eventData: Record<string, string>) => connection.current?.emit(eventName, eventData) ?? false,
    [],
  );

  const request = useCallback(
    (requestType: string, requestData?: object) =>
      connection.current
        ? connection.current.request(requestType, requestData)
        : Promise.reject(new ObsRequestError('OBS is not connected.')),
    [],
  );

  const desktop = useMemo(() => (bridge ? { remember, setRemember } : null), [bridge, remember, setRemember]);

  return { status, error, connect, disconnect, emit, request, desktop };
}
