import type { TickerSeparator } from '../../types/widget';

const PATHS = {
  dot: 'M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10z',
  star: 'm12 2 2.9 6.3 6.9.8-5.1 4.7 1.4 6.8-6.1-3.4-6.1 3.4 1.4-6.8-5.1-4.7 6.9-.8z',
  diamond: 'm12 3 7 9-7 9-7-9z',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
} as const;

export function Separator({ separator }: { separator: TickerSeparator }) {
  return (
    <span className="ticker-separator">
      {separator.kind === 'text' ? (
        separator.value
      ) : (
        <svg viewBox="0 0 24 24" width="0.8em" height="0.8em" fill="currentColor" aria-hidden="true">
          <path d={PATHS[separator.icon]} />
        </svg>
      )}
    </span>
  );
}
