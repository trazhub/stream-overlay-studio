import { ALERT_CORNERS, type AlertCorner } from '../../types/widget';
import { Select } from '../controls/Select';
import { Slider } from '../controls/Slider';
import { TextField } from '../controls/TextField';
import type { PanelProps } from './types';

const CORNER_NAMES: Record<AlertCorner, string> = {
  'top-left': 'Top left',
  'top-right': 'Top right',
  'bottom-left': 'Bottom left',
  'bottom-right': 'Bottom right',
};

export function AlertContent({ config, onChange }: PanelProps<'alert'>) {
  return (
    <>
      <Select
        label="Corner"
        value={config.corner}
        options={ALERT_CORNERS}
        format={(c) => CORNER_NAMES[c]}
        onChange={(corner) => onChange({ ...config, corner })}
      />
      <TextField label="Headline" value={config.headline} onChange={(headline) => onChange({ ...config, headline })} />
      <Slider label="Distance from edge" unit="px" value={config.margin} min={0} max={400} step={5} onChange={(margin) => onChange({ ...config, margin })} />
      <p className="text-xs text-neutral-500">
        Use a full-canvas Browser Source (1920 × 1080) so the corner is a corner of your stream.
      </p>
    </>
  );
}
