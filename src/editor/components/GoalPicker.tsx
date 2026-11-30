import { RELAY_URL } from '../../config/relay';
import { TWITCH_CLIENT_ID } from '../../config/twitch';
import { Select } from '../controls/Select';
import type { GoalSlot, GoalSource } from '../state/useStudioState';

export interface GoalChoice {
  slot: GoalSlot;
  source: GoalSource;
  onSlot: (slot: GoalSlot) => void;
  onSource: (source: GoalSource) => void;
}

const NAMES: Record<GoalSource, string> = { manual: 'Manual', twitch: 'Twitch followers', youtube: 'YouTube subscribers', kick: 'Kick subscribers' };

export function GoalPicker({ slot, source, onSlot, onSource }: GoalChoice) {
  const sources: GoalSource[] = ['manual'];
  if (TWITCH_CLIENT_ID) sources.push('twitch');
  if (RELAY_URL) sources.push('youtube', 'kick');

  return (
    <div className="space-y-3 border-b border-zinc-800 p-4">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Which goal">
        {([0, 1] as const).map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={slot === n}
            className="btn aria-pressed:border-indigo-400! aria-pressed:bg-indigo-500/20"
            onClick={() => onSlot(n)}
          >
            Goal {n + 1}
          </button>
        ))}
      </div>
      <Select label="Count from" value={source} options={sources} format={(s) => NAMES[s]} onChange={onSource} />
    </div>
  );
}
