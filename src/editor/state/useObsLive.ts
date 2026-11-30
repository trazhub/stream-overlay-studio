import { useCallback, useEffect, useRef, useState } from 'react';
import type { GoalConfig } from '../../types/widget';
import { LIVE_EVENT } from '../../utils/liveGoal';
import { connectObs, type ObsConnection } from '../../utils/obsSocket';

const PASSWORD_KEY = 'overlay-studio:obs-password';
/** Re-sent regularly so a reloaded or newly shown source catches up. */
const RESEND_MS = 3000;

export type ObsStatus = 'off' | 'connecting' | 'connected' | 'error';

export interface ObsLive {
  status: ObsStatus;
  error: string;
  connect: (password: string) => void;
  disconnect: () => void;
}

function savedPassword(): string | null {
  try {
    return localStorage.getItem(PASSWORD_KEY);
  } catch {
    return null;
  }
}

export function useObsLive(goals: readonly GoalConfig[]): ObsLive {
  // A saved password means the user connected before and has not disconnected.
  const [password, setPassword] = useState(savedPassword);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<ObsStatus>(password === null ? 'off' : 'connecting');
  const [error, setError] = useState('');
  const connection = useRef<ObsConnection | null>(null);

  useEffect(() => {
    if (password === null) return;
    let retryTimer = 0;
    const socket = connectObs(password, {
      onReady: () => {
        setStatus('connected');
        setError('');
        try {
          localStorage.setItem(PASSWORD_KEY, password);
        } catch {
          // Not remembered: the user types it again next time.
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
  }, [password, attempt]);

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
    try {
      localStorage.removeItem(PASSWORD_KEY);
    } catch {
      // Nothing stored.
    }
    setPassword(null);
    setStatus('off');
    setError('');
  }, []);

  return { status, error, connect, disconnect };
}
