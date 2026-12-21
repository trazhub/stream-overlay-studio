import { formatSize, type UpdateState } from '../../utils/appUpdate';

interface NoticeProps {
  state: UpdateState;
  onInstall: () => void;
  onNotes: () => void;
  onDismiss: () => void;
}

/** A bar across the top, only when there is a new version to install or something went wrong with one. */
export function UpdateNotice({ state, onInstall, onNotes, onDismiss }: NoticeProps) {
  if (state.phase !== 'available' && state.phase !== 'installing' && state.phase !== 'error') return null;
  const update = state.phase === 'error' ? state.update : state.update;
  const size = update ? formatSize(update.size) : '';
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-200"
    >
      {state.phase === 'available' && (
        <span>
          Version <strong>{state.update.version}</strong> is available{size && ` (${size})`}.
        </span>
      )}
      {state.phase === 'installing' && (
        <span>
          Downloading and checking version <strong>{state.update.version}</strong>. The app will restart when it is installed.
        </span>
      )}
      {state.phase === 'error' && <span>{state.message}</span>}
      {(state.phase === 'available' || (state.phase === 'error' && state.update)) && (
        <button type="button" className="btn" onClick={onInstall}>
          {state.phase === 'error' ? 'Try again' : 'Update now'}
        </button>
      )}
      {update?.notesUrl && state.phase !== 'installing' && (
        <button type="button" className="btn" onClick={onNotes}>
          What&apos;s new
        </button>
      )}
      {state.phase !== 'installing' && (
        <button type="button" className="btn ml-auto" onClick={onDismiss}>
          Not now
        </button>
      )}
    </div>
  );
}

interface SettingsProps {
  version: string;
  state: UpdateState;
  auto: boolean;
  onAuto: (on: boolean) => void;
  onCheck: () => void;
}

/** A slim strip at the bottom of the app window. */
export function UpdateSettings({ version, state, auto, onAuto, onCheck }: SettingsProps) {
  const busy = state.phase === 'checking' || state.phase === 'installing';
  return (
    <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-800 bg-neutral-900 px-4 py-1.5 text-xs text-neutral-500">
      <span>VoxelOverlays desktop {version}</span>
      <button type="button" className="btn" disabled={busy} onClick={onCheck}>
        Check for updates
      </button>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" className="accent-tally" checked={auto} onChange={(e) => onAuto(e.target.checked)} />
        Check automatically
      </label>
      <span role="status">
        {state.phase === 'checking' && 'Checking…'}
        {state.phase === 'current' && 'You have the latest version.'}
        {state.phase === 'available' && `Version ${state.update.version} is available.`}
      </span>
      <span className="ml-auto">
        Checking contacts GitHub. An update is installed only if it is signed by the author.
      </span>
    </footer>
  );
}
