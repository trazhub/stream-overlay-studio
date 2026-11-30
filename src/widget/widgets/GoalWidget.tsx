import { useEffect, useState } from 'react';
import type { GoalConfig } from '../../types/widget';
import { FitBox, Surface } from '../components/Surface';

export function GoalWidget({ config }: { config: GoalConfig }) {
  const { current, target, prefix, suffix } = config;
  const ratio = current / target;

  // Start empty, then fill, so the bar animates when the source loads.
  const [fill, setFill] = useState(0);
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setFill(Math.min(1, Math.max(0, ratio))));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [ratio]);

  const locale = prefix.trim() === '₹' ? 'en-IN' : 'en-US';
  // Word suffixes ("Subs") get a space; unit suffixes ("K", "%") stay attached.
  const gap = /^[A-Za-z]{2,}/.test(suffix) ? ' ' : '';
  const format = (n: number) => `${prefix}${n.toLocaleString(locale)}${gap}${suffix}`;

  return (
    <FitBox>
      <Surface className="goal">
        <div className="goal-header">
          <span className="goal-title">{config.title}</span>
          {config.showPercentage && <span className="goal-percent">{Math.floor((current * 100) / target)}%</span>}
        </div>
        <div className="track goal-bar">
          <div
            className={`fill ${config.barStyle === 'gradient' ? 'is-gradient' : ''}`}
            style={{ transform: `scaleX(${fill})`, transitionDuration: `${config.fillMs}ms` }}
          />
        </div>
        <div className="goal-values">
          <span>{format(current)}</span>
          <span className="goal-target">{format(target)}</span>
        </div>
      </Surface>
    </FitBox>
  );
}
