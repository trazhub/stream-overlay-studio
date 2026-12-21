import { describe, expect, it } from 'vitest';
import { WIDGET_TYPES } from '../types/widget';
import { defaultConfig, recommendedSize } from './defaults';

// The Studio reads width and height of this for every tab, so a widget type without a size crashes it.
describe('recommendedSize', () => {
  it.each(WIDGET_TYPES)('gives the %s widget a positive, finite size', (type) => {
    const size = recommendedSize(defaultConfig(type));
    expect(size).toBeDefined();
    expect(Number.isFinite(size.width) && size.width > 0).toBe(true);
    expect(Number.isFinite(size.height) && size.height > 0).toBe(true);
  });
});
