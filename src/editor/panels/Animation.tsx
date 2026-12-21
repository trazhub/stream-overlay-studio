import { BAR_STYLES, PROGRESS_STYLES, SOCIAL_TRANSITIONS } from '../../types/widget';
import { Select } from '../controls/Select';
import { Slider } from '../controls/Slider';
import { Toggle } from '../controls/Toggle';
import type { PanelProps } from './types';

export function AnimationPanel({ config, onChange }: PanelProps) {
  switch (config.type) {
    case 'countdown':
      return (
        <Select label="Progress indicator" value={config.progress} options={PROGRESS_STYLES} onChange={(progress) => onChange({ ...config, progress })} />
      );
    case 'social':
      return (
        <>
          <Select label="Transition" value={config.transition} options={SOCIAL_TRANSITIONS} onChange={(transition) => onChange({ ...config, transition })} />
          <Slider label="Hold duration" unit="s" value={config.holdSeconds} min={1} max={30} onChange={(holdSeconds) => onChange({ ...config, holdSeconds })} />
          <Slider label="Transition speed" unit="ms" value={config.transitionMs} min={100} max={2000} step={50} onChange={(transitionMs) => onChange({ ...config, transitionMs })} />
        </>
      );
    case 'goal':
      return (
        <>
          <Select label="Bar fill style" value={config.barStyle} options={BAR_STYLES} onChange={(barStyle) => onChange({ ...config, barStyle })} />
          <Slider label="Fill animation" unit="ms" value={config.fillMs} min={0} max={5000} step={100} onChange={(fillMs) => onChange({ ...config, fillMs })} />
        </>
      );
    case 'ticker':
      return (
        <Slider label="Scroll speed" unit="px/s" value={config.speed} min={10} max={600} step={5} onChange={(speed) => onChange({ ...config, speed })} />
      );
    case 'events':
      return <p className="text-xs text-neutral-500">Entries appear as alerts arrive. There is nothing to time.</p>;
    case 'credits':
      return (
        <>
          <Slider label="Scroll speed" unit="px/s" value={config.speed} min={10} max={300} step={5} onChange={(speed) => onChange({ ...config, speed })} />
          <Toggle label="Loop" checked={config.loop} onChange={(loop) => onChange({ ...config, loop })} />
        </>
      );
    case 'alert':
      return (
        <>
          <Select label="Transition" value={config.transition} options={SOCIAL_TRANSITIONS} onChange={(transition) => onChange({ ...config, transition })} />
          <Slider label="Time on screen" unit="s" value={config.holdSeconds} min={1} max={30} onChange={(holdSeconds) => onChange({ ...config, holdSeconds })} />
          <Slider label="Transition speed" unit="ms" value={config.transitionMs} min={100} max={2000} step={50} onChange={(transitionMs) => onChange({ ...config, transitionMs })} />
        </>
      );
  }
}
