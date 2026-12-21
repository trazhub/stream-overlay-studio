import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { CreditsConfig } from '../../types/widget';
import { creditsDurationMs, nextRestart, type Restart } from '../../utils/credits';

export function CreditsWidget({ config }: { config: CreditsConfig }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ content: 0, viewport: 0 });
  const restart = useRef<Restart>({ key: '', n: 0 });

  // These two elements are never replaced, so the observer always watches live nodes.
  useLayoutEffect(() => {
    const o = outer.current!;
    const i = inner.current!;
    const measure = () => {
      const next = { content: i.offsetHeight, viewport: o.clientHeight };
      setSize((s) => (s.content === next.content && s.viewport === next.viewport ? s : next));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(o);
    observer.observe(i);
    measure();
    return () => observer.disconnect();
  }, []);

  const duration = creditsDurationMs(size.content, size.viewport, config.speed);
  // A change of timing restarts the roll from the bottom instead of jumping to a new position.
  restart.current = nextRestart(restart.current, `${duration}|${config.loop}`);
  const style = {
    '--credits-start': `${size.viewport}px`,
    '--credits-end': `${-size.content}px`,
    animationDuration: `${duration}ms`,
    animationIterationCount: config.loop ? 'infinite' : 1,
  } as CSSProperties;

  return (
    <div ref={outer} className="credits-window">
      <div
        className={`credits-roll credits-roll-${restart.current.n % 2 === 0 ? 'a' : 'b'}`}
        style={size.content ? style : { visibility: 'hidden' }}
      >
        <div ref={inner} className="credits-content">
          {config.title && <div className="credits-title">{config.title}</div>}
          {config.sections.map((section, i) => (
            <section key={i} className="credits-section">
              {section.heading && <h2 className="credits-heading">{section.heading}</h2>}
              {section.names
                .filter((name) => name.trim() !== '')
                .map((name, j) => (
                  <div key={j} className="credits-name">
                    {name}
                  </div>
                ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
