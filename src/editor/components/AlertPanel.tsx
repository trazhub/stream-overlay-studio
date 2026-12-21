import { useState } from 'react';
import type { ObsLive } from '../state/useObsLive';
import type { SubscriberAlerts } from '../state/useSubscriberAlerts';
import { verifyExpected } from '../../utils/youtubeChannel';

const VERDICT_TEXT = {
  match: ['text-emerald-400', 'Matches the channel you expected.'],
  'name-only': ['text-amber-400', 'The name matches, but names are not unique. Compare the channel ID above to be sure.'],
  mismatch: ['text-amber-400', 'This is NOT the channel you expected. Disconnect, then sign in with the right Google account.'],
  unverifiable: ['text-amber-400', 'The channel could not be confirmed, so it cannot be compared.'],
} as const;

/** Shows which channel the granted token resolves to, so a wrong account is obvious before going live. */
function ChannelIdentity({ alerts }: { alerts: SubscriberAlerts }) {
  const { identity, expected, setExpected } = alerts;
  if (identity.state === 'idle') return null;
  const verdict = identity.state === 'done' ? verifyExpected(identity.identity, expected) : 'unknown';
  return (
    <div className="space-y-1.5 rounded-md border border-neutral-800 p-2 text-xs" data-testid="channel-identity">
      <div className="label-caps text-neutral-400">Signed-in channel</div>
      {identity.state === 'checking' && <p className="text-neutral-500">Checking which channel this sign-in belongs to…</p>}
      {identity.state === 'unverified' && (
        <p className="text-amber-400">
          Could not confirm which channel this is. Alerts still watch whichever channel you signed in with, so check
          your Google account before relying on them.
        </p>
      )}
      {identity.state === 'done' && identity.identity.kind === 'ok' && (
        <p className="text-neutral-200">
          <strong>{identity.identity.channel.title}</strong>
          {identity.identity.channel.handle && <> ({identity.identity.channel.handle})</>}
          <span className="block break-all text-neutral-500">Channel ID {identity.identity.channel.id}</span>
        </p>
      )}
      {identity.state === 'done' && identity.identity.kind === 'none' && (
        <p className="text-amber-400">This Google account has no YouTube channel, so there are no subscribers to watch.</p>
      )}
      {identity.state === 'done' && identity.identity.kind === 'ambiguous' && (
        <div className="text-amber-400">
          <p>YouTube returned more than one channel, so the Studio cannot tell which one is watched:</p>
          <ul className="list-inside list-disc">
            {identity.identity.channels.map((c) => (
              <li key={c.id}>
                {c.title} <span className="break-all text-neutral-500">{c.id}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <label className="block space-y-1">
        <span className="block text-neutral-400">Expected channel (optional, not saved)</span>
        <input
          className="input"
          value={expected}
          maxLength={100}
          placeholder="@handle or channel ID"
          onChange={(e) => setExpected(e.target.value)}
        />
      </label>
      {verdict !== 'unknown' && <p className={VERDICT_TEXT[verdict][0]}>{VERDICT_TEXT[verdict][1]}</p>}
    </div>
  );
}

export function AlertPanel({ alerts, obs, feedsList = false }: { alerts: SubscriberAlerts; obs: ObsLive; feedsList?: boolean }) {
  const [testResult, setTestResult] = useState<'' | 'sent' | 'no-obs'>('');
  const active = alerts.status !== 'off' && alerts.status !== 'error';

  return (
    <div className="space-y-2 border-b border-neutral-800 p-4">
      <h2 className="label-caps text-neutral-400">YouTube new-subscriber alerts</h2>

      <button
        type="button"
        className="btn w-full"
        onClick={() => setTestResult(alerts.sendTest() ? 'sent' : 'no-obs')}
      >
        Send test alert to OBS (tagged TEST)
      </button>
      <p role="status" className={`text-xs ${testResult === 'no-obs' ? 'text-amber-400' : 'text-neutral-500'}`}>
        {testResult === 'sent' && 'Test alert sent. It should appear in your OBS source.'}
        {testResult === 'no-obs' && 'OBS is not connected, so nothing was sent. Connect OBS below first.'}
        {testResult === '' && 'The preview on the right plays a sample alert on its own.'}
      </p>

      {alerts.configured ? (
        <>
          <button type="button" className="btn w-full" onClick={active ? alerts.disconnect : alerts.connect}>
            {active ? 'Disconnect YouTube' : 'Connect YouTube (read-only)'}
          </button>
          {alerts.viaBrowser && !active && (
            <p className="text-xs text-neutral-500">
              Connecting opens your default browser to sign in with Google, because Google often refuses sign-in inside an
              app window. The access is handed straight back to this app on this computer.
            </p>
          )}
        </>
      ) : (
        <p className="text-xs text-amber-400">
          Automatic alerts are not set up in this copy of the Studio: it has no Google client ID. Test alerts still
          work. See docs/youtube-alerts.md.
        </p>
      )}
      <p role="status" className={`text-xs ${alerts.status === 'error' || alerts.status === 'retrying' ? 'text-amber-400' : 'text-neutral-500'}`}>
        {alerts.status === 'connecting' &&
          (alerts.viaBrowser
            ? 'Finish signing in in your browser, then come back here. Click Disconnect YouTube to cancel.'
            : 'Waiting for Google…')}
        {alerts.status === 'watching' &&
          `Watching for new public subscribers. Last checked ${alerts.checkedAt ? new Date(alerts.checkedAt).toLocaleTimeString() : 'just now'}; existing subscribers do not alert.`}
        {alerts.status === 'retrying' && `${alerts.error} Trying again automatically.`}
        {alerts.status === 'error' && alerts.error}
      </p>
      <ChannelIdentity alerts={alerts} />
      {active && obs.status !== 'connected' && (
        <p className="text-xs text-amber-400">OBS is not connected. Alerts found now would be missed.</p>
      )}
      {alerts.missed > 0 && (
        <p className="text-xs text-amber-400">
          {alerts.missed} alert{alerts.missed === 1 ? '' : 's'} could not be sent because OBS was disconnected.
        </p>
      )}
      {feedsList && (
        <p className="text-xs text-neutral-500">
          This list shows the same alerts as the Alert overlay, but it is its own Browser Source with its own URL.
          Entries marked TEST come from the test button; everything else is a real public subscriber.
        </p>
      )}
      <p className="text-xs text-neutral-500">
        Only subscribers who made their subscription public can appear, and YouTube has no instant notification:
        the Studio checks about once a minute, so alerts arrive late. The Studio tab must stay open. Access is
        read-only, kept in this tab's memory only, and ends when you close or reload it.
      </p>
    </div>
  );
}
