import { describe, expect, it } from 'vitest';
import { defaultConfig, recommendedSize } from '../config/defaults';
import { WIDGET_TYPES } from '../types/widget';
import { sanitizeConfig } from './sanitize';
import { buildWidgetUrl, decodeConfig } from './urlState';

describe('alert widget config', () => {
  it('is one of the widget types', () => {
    expect(WIDGET_TYPES).toContain('alert');
  });

  it('defaults to the top-right corner with a headline', () => {
    const config = defaultConfig('alert');
    expect(config.corner).toBe('top-right');
    expect(config.headline).toBe('New subscriber');
  });

  it('is recommended as a full-canvas source so corners work', () => {
    expect(recommendedSize(defaultConfig('alert'))).toEqual({ width: 1920, height: 1080 });
  });

  it('falls back to the default corner and clamps numbers', () => {
    const config = sanitizeConfig({ v: 1, type: 'alert', corner: 'middle', holdSeconds: 9999, margin: -5, transitionMs: 1 });
    expect(config.type === 'alert' && config.corner).toBe('top-right');
    expect(config.type === 'alert' && config.holdSeconds).toBe(30);
    expect(config.type === 'alert' && config.margin).toBe(0);
    expect(config.type === 'alert' && config.transitionMs).toBe(100);
  });

  it('accepts every corner and keeps a valid liveId only', () => {
    for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
      const config = sanitizeConfig({ v: 1, type: 'alert', corner, liveId: 'abc123' });
      expect(config.type === 'alert' && config.corner).toBe(corner);
      expect(config.type === 'alert' && config.liveId).toBe('abc123');
    }
    const bad = sanitizeConfig({ v: 1, type: 'alert', liveId: '<script>' });
    expect(bad.type === 'alert' && bad.liveId).toBeUndefined();
  });

  it('limits the headline length', () => {
    const config = sanitizeConfig({ v: 1, type: 'alert', headline: 'x'.repeat(500) });
    expect(config.type === 'alert' && config.headline.length).toBe(80);
  });

  it('round-trips through a widget URL that carries no secrets', () => {
    const config = { ...defaultConfig('alert'), liveId: 'abc123', corner: 'bottom-left' as const };
    const url = buildWidgetUrl(config, 'https://example.test/studio.html');
    expect(decodeConfig(new URL(url).search)).toEqual(config);
  });
});
