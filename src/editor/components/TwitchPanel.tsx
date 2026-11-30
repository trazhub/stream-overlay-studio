import type { TwitchCount } from '../state/useTwitchCount';

export function TwitchPanel({ twitch }: { twitch: TwitchCount }) {
  const { connected, login, count, checkedAt, error } = twitch;

  return (
    <div className="space-y-2 border-b border-zinc-800 p-4">
      <h2 className="text-xs font-medium text-zinc-400">Twitch followers (automatic)</h2>
      <button type="button" className="btn w-full" onClick={connected ? twitch.disconnect : twitch.connect}>
        {connected ? 'Disconnect Twitch' : 'Connect Twitch'}
      </button>
      <p role="status" className={`text-xs ${error ? 'text-amber-400' : 'text-zinc-500'}`}>
        {error}
        {!error && !connected && 'Sign in to fill in Current with your follower count.'}
        {!error && connected && count === null && 'Checking Twitch…'}
        {!error &&
          connected &&
          count !== null &&
          `${login}: ${count.toLocaleString('en-US')} followers, checked ${new Date(checkedAt!).toLocaleTimeString()}. Current is filled in every minute.`}
      </p>
    </div>
  );
}
