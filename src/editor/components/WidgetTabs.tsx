import { AtSign, BellRing, Clapperboard, List, Megaphone, Target, Timer } from 'lucide-react';
import { WIDGET_TYPES, type WidgetType } from '../../types/widget';

const TABS = {
  countdown: { label: 'Countdown', Icon: Timer },
  social: { label: 'Social', Icon: AtSign },
  goal: { label: 'Goal', Icon: Target },
  ticker: { label: 'Ticker', Icon: Megaphone },
  alert: { label: 'Alert', Icon: BellRing },
  events: { label: 'Events', Icon: List },
  credits: { label: 'Credits', Icon: Clapperboard },
} as const;

export function WidgetTabs({ active, onSelect }: { active: WidgetType; onSelect: (type: WidgetType) => void }) {
  return (
    <nav className="grid grid-cols-4 gap-1 border-b border-neutral-800 p-2" aria-label="Widget type">
      {WIDGET_TYPES.map((type) => {
        const { label, Icon } = TABS[type];
        return (
          <button
            key={type}
            type="button"
            aria-pressed={active === type}
            onClick={() => onSelect(type)}
            className="flex cursor-pointer flex-col items-center gap-1 rounded-md py-2 text-xs text-neutral-400 hover:bg-neutral-800 aria-pressed:bg-neutral-800 aria-pressed:text-neutral-50 aria-pressed:shadow-[inset_0_-2px_0_var(--color-tally)]"
          >
            <Icon size={18} />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
