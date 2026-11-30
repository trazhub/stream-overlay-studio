import { AtSign, Megaphone, Target, Timer } from 'lucide-react';
import { WIDGET_TYPES, type WidgetType } from '../../types/widget';

const TABS = {
  countdown: { label: 'Countdown', Icon: Timer },
  social: { label: 'Social', Icon: AtSign },
  goal: { label: 'Goal', Icon: Target },
  ticker: { label: 'Ticker', Icon: Megaphone },
} as const;

export function WidgetTabs({ active, onSelect }: { active: WidgetType; onSelect: (type: WidgetType) => void }) {
  return (
    <nav className="grid grid-cols-4 gap-1 border-b border-zinc-800 p-2" aria-label="Widget type">
      {WIDGET_TYPES.map((type) => {
        const { label, Icon } = TABS[type];
        return (
          <button
            key={type}
            type="button"
            aria-pressed={active === type}
            onClick={() => onSelect(type)}
            className="flex cursor-pointer flex-col items-center gap-1 rounded-md py-2 text-xs text-zinc-400 hover:bg-zinc-900 aria-pressed:bg-indigo-500/20 aria-pressed:text-indigo-200"
          >
            <Icon size={18} />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
