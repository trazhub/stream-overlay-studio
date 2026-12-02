import { useLayoutEffect, useRef, useState } from 'react';
import type { TickerConfig } from '../../types/widget';
import { Separator } from '../components/SeparatorIcon';
import { Surface } from '../components/Surface';

export function TickerWidget({ config }: { config: TickerConfig }) {
  const messages = config.messages.filter((m) => m.trim() !== '');
  const viewport = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ copy: 0, viewport: 0 });
  const hasMessages = messages.length > 0;

  // Re-measure whenever text, font or source width changes.
  useLayoutEffect(() => {
    if (!viewport.current || !measure.current) return;
    const v = viewport.current;
    const m = measure.current;
    const update = () => {
      const next = { copy: m.offsetWidth, viewport: v.clientWidth };
      setSize((s) => (s.copy === next.copy && s.viewport === next.viewport ? s : next));
    };
    const observer = new ResizeObserver(update);
    observer.observe(v);
    observer.observe(m);
    update();
    return () => observer.disconnect();
  }, [hasMessages]);

  const copy = messages.map((message, i) => (
    <span key={i} className="ticker-item">
      {message}
      <Separator separator={config.separator} />
    </span>
  ));

  // One half of the track must be at least as wide as the viewport for a seamless loop.
  const repeats = size.copy ? Math.max(1, Math.ceil(size.viewport / size.copy)) : 1;
  const duration = (size.copy * repeats) / config.speed;
  const half = Array.from({ length: repeats }, (_, i) => (
    <div key={i} className="ticker-copy">
      {copy}
    </div>
  ));

  return (
    <div className="ticker-wrap">
      <Surface className="ticker">
        {config.badge.enabled && config.badge.text && (
          <div className="ticker-badge">
            <span>{config.badge.text}</span>
          </div>
        )}
        <div ref={viewport} className="ticker-viewport">
          {hasMessages && (
            <>
              <div ref={measure} className="ticker-copy ticker-measure" aria-hidden="true">
                {copy}
              </div>
              {size.copy > 0 && (
                <div
                  key={`${duration}`}
                  className="ticker-track"
                  style={{ animationDuration: `${duration}s` }}
                >
                  <div className="ticker-half">{half}</div>
                  <div className="ticker-half" aria-hidden="true">
                    {half}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </Surface>
    </div>
  );
}
