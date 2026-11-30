import { useEffect, useState, type CSSProperties } from 'react';
import type { SocialConfig } from '../../types/widget';
import { PLATFORM_NAMES, PlatformIcon } from '../components/PlatformIcon';
import { FitBox, Surface } from '../components/Surface';

/** Cycles enter -> hold -> leave through the items. A single item stays put. */
function useRotation(count: number, holdMs: number, transitionMs: number) {
  const [state, setState] = useState({ index: 0, leaving: false });

  useEffect(() => {
    if (count < 2) {
      setState({ index: 0, leaving: false });
      return;
    }
    const id = window.setTimeout(
      () =>
        setState((s) =>
          s.leaving ? { index: (s.index + 1) % count, leaving: false } : { ...s, leaving: true },
        ),
      state.leaving ? transitionMs : transitionMs + holdMs,
    );
    return () => window.clearTimeout(id);
  }, [state, count, holdMs, transitionMs]);

  return { index: state.index < count ? state.index : 0, leaving: state.leaving };
}

export function SocialWidget({ config }: { config: SocialConfig }) {
  const { items, layout, transition, transitionMs } = config;
  const { index, leaving } = useRotation(items.length, config.holdSeconds * 1000, transitionMs);
  const item = items[index];
  if (!item) return null;

  const content = (
    <>
      <span className="social-icon">
        <PlatformIcon platform={item.platform} />
      </span>
      <span className="social-text">
        {layout === 'card' && <span className="social-platform">{PLATFORM_NAMES[item.platform]}</span>}
        <span className="social-handle">{item.handle}</span>
      </span>
    </>
  );

  return (
    <FitBox>
      <div
        key={`${index}-${transition}-${layout}`}
        className={`social-motion ${leaving ? 'leave' : 'enter'}-${transition}`}
        style={{ animationDuration: `${transitionMs}ms` } as CSSProperties}
      >
        {layout === 'minimal' ? (
          <div className="social social-minimal">{content}</div>
        ) : (
          <Surface className={`social social-${layout}`}>{content}</Surface>
        )}
      </div>
    </FitBox>
  );
}
