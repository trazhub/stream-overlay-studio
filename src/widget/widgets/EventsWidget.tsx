import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { EventsConfig } from '../../types/widget';
import { createEventFeed, type FeedEntry } from '../../utils/eventFeed';
import { ALERT_EVENT, readAlertEvent } from '../../utils/subscriberAlert';
import { Surface } from '../components/Surface';

const IN_STUDIO_PREVIEW = () => window.parent !== window;

/** Made-up entries for the Studio preview only. They are always tagged, and never appear in OBS. */
const SAMPLES: FeedEntry[] = Array.from({ length: 10 }, (_, i) => ({
  id: `sample-${i}`,
  name: `Sample Subscriber ${i + 1}`,
  mock: true,
}));

export function EventsWidget({ config }: { config: EventsConfig }) {
  const { liveId, maxItems, title } = config;
  const feed = useRef(createEventFeed());
  const [items, setItems] = useState<FeedEntry[]>([]);
  const preview = IN_STUDIO_PREVIEW();
  const limit = useRef(maxItems);
  limit.current = maxItems;

  useEffect(() => {
    feed.current.trim(maxItems);
    setItems(feed.current.items());
  }, [maxItems]);

  useEffect(() => {
    if (preview || !liveId) return;
    const onAlert = (event: Event) => {
      const alert = readAlertEvent((event as CustomEvent).detail, liveId);
      if (!alert || !feed.current.add(alert, limit.current)) return;
      setItems(feed.current.items());
    };
    window.addEventListener(ALERT_EVENT, onAlert);
    return () => window.removeEventListener(ALERT_EVENT, onAlert);
  }, [liveId, preview]);

  const shown = preview ? SAMPLES.slice(0, maxItems) : items;
  if (!preview && shown.length === 0) return null;

  return (
    <div className="events-wrap" style={{ '--rows': shown.length } as CSSProperties}>
      <Surface className="events">
        {title && <div className="events-title">{title}</div>}
        <ul className="events-list">
          {shown.map((entry) => (
            <li key={entry.id} className="events-item">
              <span className="events-kind">New subscriber</span>
              <span className="events-name">{entry.name}</span>
              {entry.mock && <span className="events-tag">{preview ? 'SAMPLE' : 'TEST'}</span>}
            </li>
          ))}
        </ul>
      </Surface>
    </div>
  );
}
