import { SHADOWS, type Theme } from '../../types/widget';
import { ColorField } from '../controls/ColorField';
import { Select } from '../controls/Select';
import { Slider } from '../controls/Slider';
import type { PanelProps } from './types';

export function ThemePanel({ config, onChange }: PanelProps) {
  const { theme } = config;
  const set = (patch: Partial<Theme>) => onChange({ ...config, theme: { ...theme, ...patch, preset: 'custom' } });
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <ColorField label="Text" value={theme.textColor} onChange={(textColor) => set({ textColor })} />
        <ColorField label="Accent" value={theme.accentColor} onChange={(accentColor) => set({ accentColor })} />
        <ColorField label="Gradient end" value={theme.accentColor2} onChange={(accentColor2) => set({ accentColor2 })} />
        <ColorField label="Background" value={theme.backgroundColor} onChange={(backgroundColor) => set({ backgroundColor })} />
        <ColorField label="Border" value={theme.borderColor} onChange={(borderColor) => set({ borderColor })} />
      </div>
      <Slider label="Background opacity" value={theme.backgroundOpacity} min={0} max={1} step={0.02} onChange={(backgroundOpacity) => set({ backgroundOpacity })} />
      <Slider label="Border width" unit="px" value={theme.borderWidth} min={0} max={12} onChange={(borderWidth) => set({ borderWidth })} />
      <Slider label="Corner radius" unit="px" value={theme.borderRadius} min={0} max={60} onChange={(borderRadius) => set({ borderRadius })} />
      <Select label="Shadow" value={theme.shadow} options={SHADOWS} onChange={(shadow) => set({ shadow })} />
      <Slider label="Backdrop blur" unit="px" value={theme.blur} min={0} max={40} onChange={(blur) => set({ blur })} />
      <p className="text-xs text-zinc-500">Blur cannot affect the game or camera behind a browser source in OBS.</p>
    </>
  );
}
