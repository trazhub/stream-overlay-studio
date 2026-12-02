import { RELAY_URL } from '../../config/relay';
import { TWITCH_CLIENT_ID } from '../../config/twitch';
import { Select } from '../controls/Select';
import type { CountKind } from '../../utils/goalLabels';
import { sourceSupports, type GoalSlot, type GoalSource } from '../state/useStudioState';

export interface GoalChoice {
  slot: GoalSlot;
  source: GoalSource;
  onSlot: (slot: GoalSlot) => void;
  onSource: (source: GoalSource) => void;
  kind: CountKind;
  onKind: (kind: CountKind) => void;
}

const NAMES: Record<GoalSource, string> = { manual: 'Manual', twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick' };

export function GoalPicker({ slot, source, onSlot, onSource, kind, onKind }: GoalChoice) {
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
      <Select label="Goal type" value={kind} options={['followers', 'subscribers'] as const} onChange={onKind} />
      <Select
        label="Count from"
        value={source}
        options={sources.filter((s) => sourceSupports(s, kind))}
        format={(s) => NAMES[s]}
        onChange={onSource}
      />
      {kind === 'followers' && (
        <p className="text-xs text-zinc-500">YouTube and Kick can only count subscribers.</p>
      )}
    </div>
  );
}
