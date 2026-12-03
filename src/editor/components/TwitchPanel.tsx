import type { CountKind } from '../../utils/goalLabels';
import type { TwitchCount } from '../state/useTwitchCount';

export function TwitchPanel({ twitch, kind }: { twitch: TwitchCount; kind: CountKind }) {
  const { connected, login, checkedAt } = twitch;
  const subs = kind === 'subscribers';
  const count = subs ? twitch.subscribers : twitch.count;
  const needsPermission = subs && connected && twitch.count !== null && !twitch.canReadSubscribers;
  const error = twitch.error || (subs && connected ? twitch.subscriberError : '');

  return (
    <div className="space-y-2 border-b border-neutral-800 p-4">
      <h2 className="label-caps text-neutral-400">Twitch {kind} (automatic)</h2>
      {needsPermission && (
        <button type="button" className="btn w-full" onClick={() => twitch.connect(true)}>
          Allow subscriber count
        </button>
      )}
      <button type="button" className="btn w-full" onClick={connected ? twitch.disconnect : () => twitch.connect(subs)}>
        {connected ? 'Disconnect Twitch' : 'Connect Twitch'}
      </button>
      <p role="status" className={`text-xs ${error || needsPermission ? 'text-amber-400' : 'text-neutral-500'}`}>
        {error ||
          (needsPermission && 'Twitch needs your permission to share the subscriber count.') ||
          (!connected && `Sign in to fill in Current with your ${kind.slice(0, -1)} count.`) ||
          (count === null
            ? 'Checking Twitch…'
            : `${login}: ${count.toLocaleString('en-US')} ${kind}, checked ${new Date(checkedAt!).toLocaleTimeString()}. Current is filled in every minute.`)}
      </p>
    </div>
  );
}
