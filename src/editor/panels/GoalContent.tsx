import { NumberField } from '../controls/NumberField';
import { TextField } from '../controls/TextField';
import { Toggle } from '../controls/Toggle';
import type { PanelProps } from './types';

export function GoalContent({ config, onChange }: PanelProps<'goal'>) {
  return (
    <>
      <TextField label="Title" value={config.title} onChange={(title) => onChange({ ...config, title })} />
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="Current" value={config.current} min={0} max={1e12} onChange={(current) => onChange({ ...config, current })} />
        <NumberField label="Target" value={config.target} min={1} max={1e12} onChange={(target) => onChange({ ...config, target })} />
        <TextField label="Prefix ($, ₹)" value={config.prefix} maxLength={12} onChange={(prefix) => onChange({ ...config, prefix })} />
        <TextField label="Suffix (Subs)" value={config.suffix} maxLength={12} onChange={(suffix) => onChange({ ...config, suffix })} />
      </div>
      <Toggle label="Show percentage" checked={config.showPercentage} onChange={(showPercentage) => onChange({ ...config, showPercentage })} />
      <p className="text-xs text-zinc-500">The values live in the URL. After changing them, copy the new URL into OBS.</p>
    </>
  );
}
