import { useState } from 'react';
import type { ObsLive } from '../state/useObsLive';

export function ObsLivePanel({ live }: { live: ObsLive }) {
  const [password, setPassword] = useState('');
  const needsPassword = live.status === 'off' || live.status === 'error';

  return (
    <form
      className="space-y-2 border-b border-neutral-800 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        live.connect(password);
      }}
    >
      <h2 className="label-caps text-neutral-400">Live updates in OBS</h2>
      {needsPassword && (
        <div className="flex gap-2">
          <input
            type="password"
            className="input"
            aria-label="OBS WebSocket password"
            placeholder="OBS WebSocket password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="submit" className="btn">
            Connect
          </button>
        </div>
      )}
      {live.status !== 'off' && (
        <button type="button" className="btn w-full" onClick={live.disconnect}>
          Disconnect
        </button>
      )}
      <p role="status" className={`text-xs ${live.status === 'error' ? 'text-amber-400' : 'text-neutral-500'}`}>
        {live.status === 'connected' && 'Connected. Goal changes are sent to OBS as you make them.'}
        {live.status === 'connecting' && 'Connecting to OBS…'}
        {live.status === 'error' && live.error}
        {live.status === 'off' &&
          'In OBS, enable Tools → WebSocket Server Settings. Then connect, and copy the OBS URL into your source once.'}
      </p>
    </form>
  );
}
