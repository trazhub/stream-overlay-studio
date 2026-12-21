import { describe, expect, it } from 'vitest';
import { ALERT_EVENT, createAlertDeduper, readAlertEvent, alertEventData } from './subscriberAlert';

describe('alert events', () => {
  it('uses a distinct event name from goal updates', () => {
    expect(ALERT_EVENT).toBe('overlay-studio:alert');
  });

  it('round-trips an alert for the matching overlay', () => {
    const data = alertEventData('live1', { id: 'UC1', name: 'Ann' });
    expect(readAlertEvent(data, 'live1')).toEqual({ id: 'UC1', name: 'Ann' });
  });

  it('contains only strings and no secrets', () => {
    const data = alertEventData('live1', { id: 'UC1', name: 'Ann' });
    expect(Object.values(data).every((v) => typeof v === 'string')).toBe(true);
  });

  it('ignores alerts addressed to another overlay', () => {
    expect(readAlertEvent(alertEventData('other', { id: 'UC1', name: 'Ann' }), 'live1')).toBeNull();
  });

  it.each([null, undefined, 5, 'x', {}, { alert: 5 }, { alert: '{not json' }, { alert: '{"liveId":"live1"}' }])(
    'ignores malformed detail %j',
    (detail) => {
      expect(readAlertEvent(detail, 'live1')).toBeNull();
    },
  );

  it('cleans up names: strips control characters and limits the length', () => {
    const data = alertEventData('live1', { id: 'UC1', name: `A\u0000\u202Eb${'x'.repeat(200)}` });
    const read = readAlertEvent(data, 'live1');
    expect(read?.name).not.toMatch(/[\u0000-\u001f\u202e]/);
    expect(read!.name.length).toBeLessThanOrEqual(60);
  });

  it('falls back to a generic name when the name is empty', () => {
    expect(readAlertEvent(alertEventData('live1', { id: 'UC1', name: '  ' }), 'live1')?.name).toBe('Someone new');
  });
});

describe('createAlertDeduper', () => {
  it('accepts an id once', () => {
    const seen = createAlertDeduper();
    expect(seen('a')).toBe(true);
    expect(seen('a')).toBe(false);
    expect(seen('b')).toBe(true);
  });

  it('remembers a bounded number of ids', () => {
    const seen = createAlertDeduper(2);
    seen('a');
    seen('b');
    seen('c');
    expect(seen('a')).toBe(true);
  });
});

describe('name cleaning (review fixes)', () => {
  const read = (name: string) => readAlertEvent(alertEventData('l', { id: 'x', name }), 'l')?.name;

  it('removes line separators, letter marks and invisible joiners', () => {
    expect(read('A\u2028B\u2029C\u061cD\u2060E\u2064F')).toBe('ABCDEF');
  });

  it('collapses runs of whitespace and newlines into single spaces', () => {
    expect(read('Ann   \n\t Lee')).toBe('Ann Lee');
  });

  it('leaves markup as literal text for the widget to render as text', () => {
    expect(read('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
  });
});
