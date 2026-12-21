import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { shouldCheckNow, type UpdateState } from '../../utils/appUpdate';
import {
  getDesktopBridge,
  readAutoUpdatePreference,
  readLastUpdateCheck,
  writeAutoUpdatePreference,
  writeLastUpdateCheck,
} from '../../utils/desktop';

/** Wait a moment after launch so the window is up and the check never slows it down. */
const FIRST_CHECK_MS = 4000;

export interface AppUpdateControl {
  version: string;
  state: UpdateState;
  auto: boolean;
  setAuto: (on: boolean) => void;
  check: () => void;
  install: () => void;
  openNotes: () => void;
  /** Hides the notice until the next check. */
  dismiss: () => void;
}

/** Checks for new versions of the desktop app. Returns null in a browser, which has nothing to update. */
export function useAppUpdate(): AppUpdateControl | null {
  const bridge = useMemo(() => getDesktopBridge(), []);
  const [version, setVersion] = useState('');
  const [state, setState] = useState<UpdateState>({ phase: 'idle' });
  const [auto, setAutoState] = useState(() => (bridge ? readAutoUpdatePreference() : false));
  const running = useRef(false);

  const check = useCallback(() => {
    if (!bridge || running.current) return;
    running.current = true;
    setState({ phase: 'checking' });
    bridge.updates.check().then(
      (update) => {
        running.current = false;
        writeLastUpdateCheck(Date.now());
        setState(update ? { phase: 'available', update } : { phase: 'current' });
      },
      (error: unknown) => {
        running.current = false;
        setState({ phase: 'error', message: error instanceof Error ? error.message : 'Could not check for updates.' });
      },
    );
  }, [bridge]);

  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;
    void bridge.updates.version().then((v) => {
      if (!cancelled) setVersion(v);
    }, () => {});
    // Automatic checks are rationed, so a shared network does not use up GitHub's allowance for everyone on it.
    if (!auto || !shouldCheckNow(Date.now(), readLastUpdateCheck())) return () => void (cancelled = true);
    const timer = window.setTimeout(check, FIRST_CHECK_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // Looks once per launch. The tick only decides whether that happens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge]);

  const install = useCallback(() => {
    if (!bridge) return;
    const update = state.phase === 'available' || state.phase === 'error' ? state.update : undefined;
    if (!update) return;
    setState({ phase: 'installing', update });
    // On success the app restarts, so this never answers. On failure it says why.
    bridge.updates.install().catch((error: unknown) => {
      setState({ phase: 'error', message: error instanceof Error ? error.message : 'The update could not be installed.', update });
    });
  }, [bridge, state]);

  const openNotes = useCallback(() => {
    const update = state.phase === 'available' || state.phase === 'error' || state.phase === 'installing' ? state.update : undefined;
    if (bridge && update?.notesUrl) void bridge.updates.openPage(update.notesUrl).catch(() => {});
  }, [bridge, state]);

  const setAuto = useCallback((on: boolean) => {
    setAutoState(on);
    writeAutoUpdatePreference(on);
  }, []);

  const dismiss = useCallback(() => setState({ phase: 'current' }), []);

  return bridge ? { version, state, auto, setAuto, check, install, openNotes, dismiss } : null;
}
