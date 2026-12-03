import { useState } from 'react';
import type { RelayCount, RelayPlatform } from '../state/useRelayCount';

const TEXT = {
  youtube: {
    heading: 'YouTube subscribers (automatic)',
    label: 'YouTube channel',
    placeholder: '@yourchannel',
    hint: 'Enter your channel handle to fill in Current automatically.',
  },
  kick: {
    heading: 'Kick subscribers (automatic)',
    label: 'Kick channel',
    placeholder: 'yourchannel',
    hint: 'Enter your Kick channel name to fill in Current automatically.',
  },
} as const;

export function RelayPanel({ platform, relay }: { platform: RelayPlatform; relay: RelayCount }) {
  const text = TEXT[platform];
  const [channel, setChannel] = useState('');
  const { settings, count, checkedAt, error } = relay;

  return (
    <form
      className="space-y-2 border-b border-neutral-800 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (channel.trim()) relay.start({ channel: channel.trim() });
      }}
    >
      <h2 className="label-caps text-neutral-400">{text.heading}</h2>
      {settings ? (
        <button type="button" className="btn w-full" onClick={relay.stop}>
          Stop
        </button>
      ) : (
        <div className="flex gap-2">
          <input
            className="input"
            aria-label={text.label}
            placeholder={text.placeholder}
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
          />
          <button type="submit" className="btn">
            Start
          </button>
        </div>
      )}
      <p role="status" className={`text-xs ${error ? 'text-amber-400' : 'text-neutral-500'}`}>
        {!settings && text.hint}
        {settings && error}
        {settings && !error && count === null && 'Checking…'}
        {settings && !error && count !== null &&
          `${count.toLocaleString('en-US')} subscribers, checked ${new Date(checkedAt!).toLocaleTimeString()}. Current is filled in every 5 minutes.`}
      </p>
    </form>
  );
}
