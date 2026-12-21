import { Slider } from '../controls/Slider';
import { TextField } from '../controls/TextField';
import type { PanelProps } from './types';

export function EventsContent({ config, onChange }: PanelProps<'events'>) {
  return (
    <>
      <TextField label="Title" value={config.title} onChange={(title) => onChange({ ...config, title })} />
      <Slider label="Entries shown" value={config.maxItems} min={1} max={10} onChange={(maxItems) => onChange({ ...config, maxItems })} />
      <p className="text-xs text-neutral-500">
        The preview shows made-up entries tagged SAMPLE. In OBS the list starts empty and fills with real
        subscribers as they alert; test alerts appear tagged TEST. It is cleared when the source reloads.
      </p>
    </>
  );
}
