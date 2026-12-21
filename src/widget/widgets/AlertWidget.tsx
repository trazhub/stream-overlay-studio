import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AlertConfig } from '../../types/widget';
import { ALERT_EVENT, createAlertDeduper, readAlertEvent, type AlertPayload } from '../../utils/subscriberAlert';
import { Surface } from '../components/Surface';

const MAX_QUEUED = 20;
/** The Studio preview has no OBS to send alerts, so it plays a sample one. */
const IN_STUDIO_PREVIEW = () => window.parent !== window;

interface Shown {
  alert: AlertPayload;
  leaving: boolean;
}

export function AlertWidget({ config }: { config: AlertConfig }) {
  const { liveId, corner, margin, transition, transitionMs, headline } = config;
  const [shown, setShown] = useState<Shown | null>(null);
  const latest = useRef(config);
  latest.current = config;
  const queue = useRef<AlertPayload[]>([]);
  const busy = useRef(false);
  const timers = useRef<number[]>([]);
  const dedupe = useRef(createAlertDeduper());
  const pump = useRef<() => void>(() => {});

  useEffect(() => {
    const clear = () => {
      timers.current.forEach((id) => window.clearTimeout(id));
      timers.current = [];
    };
    pump.current = () => {
      if (busy.current) return;
      const alert = queue.current.shift();
      if (!alert) return;
      busy.current = true;
      setShown({ alert, leaving: false });
      const { holdSeconds, transitionMs: ms } = latest.current;
      timers.current.push(
        window.setTimeout(() => setShown((s) => (s ? { ...s, leaving: true } : s)), ms + holdSeconds * 1000),
        window.setTimeout(() => {
          busy.current = false;
          setShown(null);
          pump.current();
        }, ms * 2 + holdSeconds * 1000),
      );
    };
    return () => {
      clear();
      busy.current = false;
      pump.current = () => {};
    };
  }, []);

  // Alerts raised in OBS by the Studio. Anything for another overlay, or malformed, is ignored.
  useEffect(() => {
    if (IN_STUDIO_PREVIEW() || !liveId) return;
    const onAlert = (event: Event) => {
      const alert = readAlertEvent((event as CustomEvent).detail, liveId);
      if (!alert || !dedupe.current(alert.id)) return;
      if (queue.current.length < MAX_QUEUED) queue.current.push(alert);
      pump.current();
    };
    window.addEventListener(ALERT_EVENT, onAlert);
    return () => window.removeEventListener(ALERT_EVENT, onAlert);
  }, [liveId]);

  // Studio preview: replay a sample whenever the settings change, so edits are visible at once.
  const settingsKey = JSON.stringify(config);
  useEffect(() => {
    if (!IN_STUDIO_PREVIEW()) return;
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    busy.current = false;
    queue.current = [{ id: `preview-${settingsKey.length}-${Date.now()}`, name: 'Preview Subscriber', mock: true }];
    setShown(null);
    pump.current();
    const { holdSeconds, transitionMs: ms } = latest.current;
    const again = window.setInterval(() => {
      queue.current.push({ id: `preview-${Date.now()}`, name: 'Preview Subscriber', mock: true });
      pump.current();
    }, ms * 2 + holdSeconds * 1000 + 2500);
    return () => window.clearInterval(again);
  }, [settingsKey]);

  if (!shown) return null;
  const { alert, leaving } = shown;
  return (
    <div className={`alert-slot alert-${corner}`} style={{ '--alert-margin': `${margin}px` } as CSSProperties}>
      <div
        key={alert.id}
        className={`social-motion ${leaving ? 'leave' : 'enter'}-${transition}`}
        style={{ animationDuration: `${transitionMs}ms` } as CSSProperties}
      >
        <Surface className="alert-card">
          <span className="alert-headline">{headline}</span>
          <span className="alert-name">{alert.name}</span>
          {alert.mock && <span className="events-tag alert-tag">{IN_STUDIO_PREVIEW() ? 'SAMPLE' : 'TEST'}</span>}
        </Surface>
      </div>
    </div>
  );
}
