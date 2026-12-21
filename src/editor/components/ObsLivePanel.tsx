import { useState } from 'react';
import type { ObsLive, ObsStatus } from '../state/useObsLive';

/** The password is only asked for while there is no connection to keep. */
export function needsPassword(status: ObsStatus): boolean {
  return status === 'off' || status === 'error';
}

/**
 * Owns the typed password. It exists only while the field is on screen, so React discards the value
 * as soon as Connect is pressed or the connection is dropped, and the field always comes back empty.
 */
function PasswordField({ onConnect }: { onConnect: (password: string) => void }) {
  const [password, setPassword] = useState('');
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onConnect(password);
      }}
    >
      <input
        type="password"
        className="input"
        aria-label="OBS WebSocket password"
        placeholder="OBS WebSocket password"
        autoComplete="off"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <button type="submit" className="btn">
        Connect
      </button>
    </form>
  );
}

export function ObsLivePanel({ live }: { live: ObsLive }) {
  const { desktop } = live;
  return (
    <div className="space-y-2 border-b border-neutral-800 p-4">
      <h2 className="label-caps text-neutral-400">Live updates in OBS</h2>
      {needsPassword(live.status) && <PasswordField onConnect={live.connect} />}
      {desktop && (
        <label className="flex items-center gap-2 text-xs text-neutral-300">
          <input
            type="checkbox"
            className="accent-tally"
            checked={desktop.remember}
            onChange={(e) => desktop.setRemember(e.target.checked)}
          />
          Remember on this computer
        </label>
      )}
      {live.status !== 'off' && (
        <button type="button" className="btn w-full" onClick={live.disconnect}>
          Disconnect{desktop?.remember ? ' and forget the password' : ''}
        </button>
      )}
      <p role="status" className={`text-xs ${live.status === 'error' ? 'text-amber-400' : 'text-neutral-500'}`}>
        {live.status === 'connected' && 'Connected. Goal changes and subscriber alerts are sent to OBS.'}
        {live.status === 'connecting' && 'Connecting to OBS…'}
        {live.status === 'error' && live.error}
        {live.status === 'off' &&
          'In OBS, enable Tools → WebSocket Server Settings. Then connect, and use Add to OBS at the top to put the overlay in your scene.'}
      </p>
      <p className="text-xs text-neutral-500">
        {desktop?.remember
          ? 'The password is kept in Windows Credential Manager on this computer, for VoxelOverlays only. It is not stored in the app\'s files or in any link, and the app reconnects with it on launch.'
          : "The password is kept in this tab's memory only. It is not saved, so after you reload or close the Studio you type it again."}
      </p>
    </div>
  );
}
