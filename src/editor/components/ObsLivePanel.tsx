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
  return (
    <div className="space-y-2 border-b border-neutral-800 p-4">
      <h2 className="label-caps text-neutral-400">Live updates in OBS</h2>
      {needsPassword(live.status) && <PasswordField onConnect={live.connect} />}
      {live.status !== 'off' && (
        <button type="button" className="btn w-full" onClick={live.disconnect}>
          Disconnect
        </button>
      )}
      <p role="status" className={`text-xs ${live.status === 'error' ? 'text-amber-400' : 'text-neutral-500'}`}>
        {live.status === 'connected' && 'Connected. Goal changes and subscriber alerts are sent to OBS.'}
        {live.status === 'connecting' && 'Connecting to OBS…'}
        {live.status === 'error' && live.error}
        {live.status === 'off' &&
          'In OBS, enable Tools → WebSocket Server Settings. Then connect, and copy the OBS URL into your source once.'}
      </p>
      <p className="text-xs text-neutral-500">
        The password is kept in this tab's memory only. It is not saved, so after you reload or close the Studio you
        type it again.
      </p>
    </div>
  );
}
