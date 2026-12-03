import { useEffect, useMemo, useState } from 'react';
import type { CountdownConfig } from '../../types/widget';
import { formatRemaining } from '../../utils/time';
import { FitBox, Surface } from '../components/Surface';

function useCountdown(timer: CountdownConfig['timer']) {
  const seconds = timer.mode === 'duration' ? timer.seconds : null;
  const targetAt = timer.mode === 'target' ? timer.targetAt : null;
  const startedAt = timer.mode === 'target' ? timer.startedAt : null;

  // A duration timer starts when first shown and restarts only when its length changes.
  const { end, total } = useMemo(() => {
    if (seconds !== null) return { end: Date.now() + seconds * 1000, total: seconds };
    return { end: targetAt!, total: Math.max(1, (targetAt! - startedAt!) / 1000) };
  }, [seconds, targetAt, startedAt]);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [end]);

  // `now` can be one render stale after `end` changes, so cap at the total.
  const remaining = Math.min(Math.ceil(total), Math.max(0, Math.ceil((end - now) / 1000)));
  return { remaining, total };
}

/** Fixed-width digit cells stop fonts without tabular figures from jittering. */
function Digits({ text }: { text: string }) {
  return (
    <span className="digits" role="timer" aria-label={text}>
      {[...text].map((char, i) => (
        <span key={i} className={/\d/.test(char) ? 'digit' : 'punct'}>
          {char}
        </span>
      ))}
    </span>
  );
}

const RADIUS = 46;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function CountdownWidget({ config }: { config: CountdownConfig }) {
  const { remaining, total } = useCountdown(config.timer);
  const done = remaining === 0;
  // Aim one second ahead so the linear transition reaches zero as the timer does.
  const fraction = Math.min(1, Math.max(0, (remaining - 1) / total));
  const ring = config.progress === 'ring';
  const text = formatRemaining(remaining);

  const body = done ? (
    <div className="countdown-end">{config.endMessage}</div>
  ) : (
    <>
      {config.label && <div className="countdown-label">{config.label}</div>}
      <div className={`countdown-time ${text.length > 5 ? 'is-long' : ''} ${text.includes('d') ? 'has-days' : ''}`}>
        <Digits text={text} />
      </div>
    </>
  );

  return (
    <FitBox>
      <Surface
        className={`countdown ${ring ? 'countdown-ring' : ''} ${config.typography.fontFamily === 'Press Start 2P' ? 'is-wide-font' : ''}`}
      >
        {ring && (
          <svg className="ring" viewBox="0 0 100 100" aria-hidden="true">
            <circle className="ring-track" cx="50" cy="50" r={RADIUS} />
            <circle
              className="ring-fill"
              cx="50"
              cy="50"
              r={RADIUS}
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
              opacity={done ? 0 : 1}
            />
          </svg>
        )}
        <div className="countdown-body">{body}</div>
        {config.progress === 'bar' && (
          <div className="track countdown-bar">
            <div className="fill is-gradient countdown-fill" style={{ transform: `scaleX(${fraction})` }} />
          </div>
        )}
      </Surface>
    </FitBox>
  );
}
