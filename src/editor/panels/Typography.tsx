import { FONT_AVAILABLE_WEIGHTS, nearestWeight } from '../../config/fonts';
import { FONT_FAMILIES, type Typography } from '../../types/widget';
import { Select } from '../controls/Select';
import { Slider } from '../controls/Slider';
import { Toggle } from '../controls/Toggle';
import type { PanelProps } from './types';

export function TypographyPanel({ config, onChange }: PanelProps) {
  const type = config.typography;
  const set = (patch: Partial<Typography>) => onChange({ ...config, typography: { ...type, ...patch } });
  return (
    <>
      <Select
        label="Google Font"
        value={type.fontFamily}
        options={FONT_FAMILIES}
        onChange={(fontFamily) => set({ fontFamily, fontWeight: nearestWeight(fontFamily, type.fontWeight) })}
      />
      <Select
        label="Weight"
        value={type.fontWeight}
        options={FONT_AVAILABLE_WEIGHTS[type.fontFamily]}
        onChange={(fontWeight) => set({ fontWeight })}
      />
      <Slider label="Size" unit="px" value={type.fontSize} min={10} max={96} onChange={(fontSize) => set({ fontSize })} />
      <Slider label="Letter spacing" unit="em" value={type.letterSpacing} min={-0.05} max={0.3} step={0.01} onChange={(letterSpacing) => set({ letterSpacing })} />
      <Toggle label="Uppercase" checked={type.uppercase} onChange={(uppercase) => set({ uppercase })} />
    </>
  );
}
