import { describe, expect, it } from 'vitest';
import { defaultConfig, recommendedSize } from '../config/defaults';
import { WIDGET_TYPES } from '../types/widget';
import { creditsDurationMs, nextRestart } from './credits';
import { createEventFeed } from './eventFeed';
import { sanitizeConfig } from './sanitize';
import { alertEventData, readAlertEvent } from './subscriberAlert';
import { buildWidgetUrl, decodeConfig } from './urlState';

describe('mock versus live alerts', () => {
  it('marks a test alert as mock and carries the flag through the event', () => {
    const data = alertEventData('l', { id: 'test-1', name: 'Test Subscriber', mock: true });
    expect(readAlertEvent(data, 'l')).toEqual({ id: 'test-1', name: 'Test Subscriber', mock: true });
  });

  it('treats an alert without the flag as live', () => {
    const read = readAlertEvent(alertEventData('l', { id: 'UC1', name: 'Ann' }), 'l');
    expect(read?.mock).toBeUndefined();
  });

  it('ignores a flag that is not exactly true', () => {
    const detail = { alert: JSON.stringify({ liveId: 'l', id: 'UC1', name: 'Ann', mock: 'true' }) };
    expect(readAlertEvent(detail, 'l')?.mock).toBeUndefined();
  });
});

describe('event feed', () => {
  const entry = (id: string, mock = false) => ({ id, name: `n${id}`, mock });

  it('lists newest first and keeps only the newest entries', () => {
    const feed = createEventFeed();
    for (const id of ['a', 'b', 'c', 'd']) feed.add(entry(id), 3);
    expect(feed.items().map((e) => e.id)).toEqual(['d', 'c', 'b']);
  });

  it('ignores an id it already has', () => {
    const feed = createEventFeed();
    expect(feed.add(entry('a'), 5)).toBe(true);
    expect(feed.add(entry('a'), 5)).toBe(false);
    expect(feed.items()).toHaveLength(1);
  });

  it('keeps the mock flag so test entries stay distinguishable', () => {
    const feed = createEventFeed();
    feed.add(entry('live'), 5);
    feed.add(entry('test-1', true), 5);
    expect(feed.items().map((e) => e.mock)).toEqual([true, false]);
  });

  it('trims to a smaller limit when asked', () => {
    const feed = createEventFeed();
    for (const id of ['a', 'b', 'c']) feed.add(entry(id), 5);
    feed.trim(2);
    expect(feed.items().map((e) => e.id)).toEqual(['c', 'b']);
  });
});

describe('creditsDurationMs', () => {
  it('scrolls the content and the screen height at the chosen speed', () => {
    expect(creditsDurationMs(1000, 500, 100)).toBe(15_000);
  });

  it('never divides by zero or goes negative', () => {
    expect(Number.isFinite(creditsDurationMs(1000, 500, 0))).toBe(true);
    expect(creditsDurationMs(-5, -5, 50)).toBeGreaterThan(0);
  });
});

describe('events widget config', () => {
  it('is a widget type with sensible defaults', () => {
    expect(WIDGET_TYPES).toContain('events');
    const config = defaultConfig('events');
    expect(config.title).toBe('Recent events');
    expect(config.maxItems).toBe(5);
  });

  it('clamps the number of entries and keeps only a valid live ID', () => {
    const high = sanitizeConfig({ v: 1, type: 'events', maxItems: 999, liveId: 'ok-1' });
    expect(high.type === 'events' && high.maxItems).toBe(10);
    expect(high.type === 'events' && high.liveId).toBe('ok-1');
    const low = sanitizeConfig({ v: 1, type: 'events', maxItems: 0, liveId: 'bad id!' });
    expect(low.type === 'events' && low.maxItems).toBe(1);
    expect(low.type === 'events' && low.liveId).toBeUndefined();
  });

  it('round-trips through a widget URL', () => {
    const config = { ...defaultConfig('events'), liveId: 'abc', maxItems: 3 };
    expect(decodeConfig(new URL(buildWidgetUrl(config, 'https://x.test/studio.html')).search)).toEqual(config);
  });

  it('has a recommended size that grows with the entries shown', () => {
    const few = recommendedSize({ ...defaultConfig('events'), maxItems: 2 });
    const many = recommendedSize({ ...defaultConfig('events'), maxItems: 8 });
    expect(many.height).toBeGreaterThan(few.height);
  });
});

describe('credits widget config', () => {
  it('is a widget type with example sections', () => {
    expect(WIDGET_TYPES).toContain('credits');
    const config = defaultConfig('credits');
    expect(config.sections.length).toBeGreaterThan(0);
    expect(config.loop).toBe(false);
  });

  it('limits sections, names, lengths and speed', () => {
    const config = sanitizeConfig({
      v: 1,
      type: 'credits',
      speed: 100000,
      sections: Array.from({ length: 40 }, () => ({ heading: 'h'.repeat(500), names: Array(500).fill('n'.repeat(500)) })),
    });
    if (config.type !== 'credits') throw new Error('wrong type');
    expect(config.speed).toBe(300);
    expect(config.sections).toHaveLength(12);
    expect(config.sections[0]!.heading.length).toBe(80);
    expect(config.sections[0]!.names).toHaveLength(50);
    expect(config.sections[0]!.names[0]!.length).toBe(60);
  });

  it('drops names that are not text and falls back to the default sections', () => {
    const config = sanitizeConfig({ v: 1, type: 'credits', sections: [{ heading: 'A', names: ['ok', 5, null] }] });
    expect(config.type === 'credits' && config.sections).toEqual([{ heading: 'A', names: ['ok'] }]);
    const fallback = sanitizeConfig({ v: 1, type: 'credits', sections: 'nope' });
    expect(fallback.type === 'credits' && fallback.sections).toEqual(defaultConfig('credits').sections);
  });

  it('round-trips through a widget URL', () => {
    const config = { ...defaultConfig('credits'), speed: 80, loop: true };
    expect(decodeConfig(new URL(buildWidgetUrl(config, 'https://x.test/studio.html')).search)).toEqual(config);
  });
});

describe('nextRestart', () => {
  it('keeps the same animation while the timing is unchanged', () => {
    const first = nextRestart({ key: '', n: 0 }, '1000|false');
    expect(nextRestart(first, '1000|false')).toBe(first);
  });

  it('alternates between two animation names whenever the timing changes, so the roll restarts', () => {
    const a = nextRestart({ key: '', n: 0 }, 'a');
    const b = nextRestart(a, 'b');
    const c = nextRestart(b, 'c');
    expect([a.n % 2, b.n % 2, c.n % 2]).toEqual([1, 0, 1]);
  });
});
