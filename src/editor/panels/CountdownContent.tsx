import { DraftInput } from '../controls/DraftInput';
import { Field } from '../controls/Field';
import { Select } from '../controls/Select';
import { TextField } from '../controls/TextField';
import { formatMmSs, parseMmSs, toDateTimeLocal } from '../../utils/time';
import type { PanelProps } from './types';

export function CountdownContent({ config, onChange }: PanelProps<'countdown'>) {
  const { timer } = config;
  return (
    <>
      <Select
        label="Timer mode"
        value={timer.mode}
        options={['duration', 'target'] as const}
        format={(m) => (m === 'duration' ? 'Fixed duration' : 'Target date and time')}
        onChange={(mode) => {
          const now = Date.now();
          onChange({
            ...config,
            timer:
              mode === 'duration'
                ? { mode, seconds: 300 }
                : { mode, startedAt: now, targetAt: now + 3_600_000 },
          });
        }}
      />
      {timer.mode === 'duration' ? (
        <Field label="Duration (MM:SS)" hint="Restarts each time OBS reloads the source.">
          <DraftInput
            value={formatMmSs(timer.seconds)}
            onCommit={(text) => {
              const seconds = parseMmSs(text);
              if (seconds === null) return false;
              onChange({ ...config, timer: { mode: 'duration', seconds } });
              return true;
            }}
          />
        </Field>
      ) : (
        <Field label="Counts down to" hint="Your local time.">
          <input
            type="datetime-local"
            className="input"
            value={toDateTimeLocal(timer.targetAt)}
            onChange={(e) => {
              const targetAt = new Date(e.target.value).getTime();
              if (!Number.isFinite(targetAt)) return;
              onChange({
                ...config,
                timer: { mode: 'target', targetAt, startedAt: Math.min(Date.now(), targetAt) },
              });
            }}
          />
        </Field>
      )}
      <TextField label="Label" value={config.label} onChange={(label) => onChange({ ...config, label })} />
      <TextField label="End message" value={config.endMessage} onChange={(endMessage) => onChange({ ...config, endMessage })} />
    </>
  );
}
