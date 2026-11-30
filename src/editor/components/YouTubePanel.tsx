import { useState } from 'react';
import type { YouTubeCount } from '../state/useYouTubeCount';

export function YouTubePanel({ youtube }: { youtube: YouTubeCount }) {
  const [channel, setChannel] = useState('');
  const { settings, count, checkedAt, error } = youtube;

  return (
    <form
      className="space-y-2 border-b border-zinc-800 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (channel.trim()) youtube.start({ channel: channel.trim() });
      }}
    >
      <h2 className="text-xs font-medium text-zinc-400">YouTube subscribers (automatic)</h2>
      {settings ? (
        <button type="button" className="btn w-full" onClick={youtube.stop}>
          Stop
        </button>
      ) : (
        <div className="flex gap-2">
          <input
            className="input"
            aria-label="YouTube channel"
            placeholder="@yourchannel"
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
          />
          <button type="submit" className="btn">
            Start
          </button>
        </div>
      )}
      <p role="status" className={`text-xs ${error ? 'text-amber-400' : 'text-zinc-500'}`}>
        {!settings && 'Enter your channel handle to fill in Current automatically.'}
        {settings && error}
        {settings && !error && count === null && 'Checking YouTube…'}
        {settings && !error && count !== null &&
          `${count.toLocaleString('en-US')} subscribers, checked ${new Date(checkedAt!).toLocaleTimeString()}. Current is filled in every 5 minutes.`}
      </p>
    </form>
  );
}
