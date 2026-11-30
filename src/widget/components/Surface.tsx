import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Centres its content and scales it down, never up, if the browser source is too small. */
export function FitBox({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const o = outer.current!;
    const i = inner.current!;
    const measure = () => {
      if (!i.offsetWidth || !i.offsetHeight) return;
      setScale(Math.min(1, o.clientWidth / i.offsetWidth, o.clientHeight / i.offsetHeight));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(o);
    observer.observe(i);
    measure();
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={outer} className="fit">
      <div ref={inner} className="fit-content" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

/** The themed panel: background, border, radius and shadow. */
export function Surface({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`surface ${className}`}>{children}</div>;
}
