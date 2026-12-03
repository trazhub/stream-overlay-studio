import { compressToEncodedURIComponent } from 'lz-string';
import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../config/defaults';
import { LIMITS, sanitizeConfig } from './sanitize';
import { WIDGET_TYPES, type WidgetConfig } from '../types/widget';
import { buildWidgetUrl, decodeConfig, encodeConfig } from './urlState';

const search = (payload: unknown) => `?v=1&d=${compressToEncodedURIComponent(JSON.stringify(payload))}`;
const fallback = defaultConfig('countdown');

describe('urlState', () => {
  it.each(WIDGET_TYPES)('round-trips the %s widget', (type) => {
    const config = defaultConfig(type);
    expect(decodeConfig(`?v=1&d=${encodeConfig(config)}`)).toEqual(config);
  });

  it('round-trips non-ASCII text', () => {
    const config: WidgetConfig = { ...defaultConfig('goal'), title: 'लक्ष्य 🎯 & ?=#+', prefix: '₹' };
    const url = new URL(buildWidgetUrl(config, 'https://example.github.io/studio/'));
    expect(decodeConfig(url.search)).toEqual(config);
  });

  it('resolves widget.html under a sub-path', () => {
    const url = buildWidgetUrl(fallback, 'https://example.github.io/studio/index.html?x=1#y');
    expect(url.startsWith('https://example.github.io/studio/widget.html?v=1&d=')).toBe(true);
  });

  it.each(['', '?v=1', '?v=1&d=', '?v=1&d=%%%garbage', '?v=1&d=AAAA', '?v=9&d=abc'])(
    'falls back for %j',
    (input) => expect(decodeConfig(input)).toEqual(fallback),
  );

  it('falls back for valid JSON that is not a config', () => {
    for (const payload of [null, 5, [], { type: 'nope', v: 1 }, { type: 'goal', v: 2 }]) {
      expect(decodeConfig(search(payload))).toEqual(fallback);
    }
  });

  it('defaults and clamps bad fields one at a time', () => {
    const decoded = decodeConfig(
      search({
        v: 1,
        type: 'goal',
        title: 'Kept',
        current: 'lots',
        target: -5,
        typography: { fontFamily: 'Comic Sans', fontSize: 9999 },
        theme: { textColor: 'url(https://example.com)' },
      }),
    );
    const d = defaultConfig('goal');
    expect(decoded).toMatchObject({
      title: 'Kept',
      current: d.current,
      target: 1,
      typography: { fontFamily: d.typography.fontFamily, fontSize: 96 },
      theme: { textColor: d.theme.textColor },
    });
  });

  it('caps list lengths', () => {
    const decoded = decodeConfig(search({ v: 1, type: 'ticker', messages: Array(500).fill('x') }));
    expect(decoded.type === 'ticker' && decoded.messages.length).toBe(20);
  });

  it('sanitizes boxStyle and textEffect and defaults old configs safely', () => {
    const oldConfig = decodeConfig(search({ v: 1, type: 'goal', theme: { textColor: '#ffffff' } }));
    expect(oldConfig.theme.boxStyle).toBe('flat');
    expect(oldConfig.theme.textEffect).toBe('none');

    const badStyle = decodeConfig(
      search({ v: 1, type: 'goal', theme: { boxStyle: 'evil" onload="x', textEffect: 'blink' } }),
    );
    expect(badStyle.theme.boxStyle).toBe('flat');
    expect(badStyle.theme.textEffect).toBe('none');

    const validStyle = decodeConfig(search({ v: 1, type: 'goal', theme: { boxStyle: 'holo', textEffect: '3d' } }));
    expect(validStyle.theme.boxStyle).toBe('holo');
    expect(validStyle.theme.textEffect).toBe('3d');
  });

  it('still reads the largest ticker the Studio can produce', () => {
    // Hard-to-compress text: every message full of different CJK characters.
    let seed = 1;
    const char = () => String.fromCharCode(0x4e00 + ((seed = (seed * 48271) % 2147483647) % 20000));
    const largest = sanitizeConfig({
      v: 1,
      type: 'ticker',
      messages: Array.from({ length: LIMITS.messages }, () => Array.from({ length: LIMITS.longText }, char).join('')),
    });
    expect(decodeConfig(`?v=1&d=${encodeConfig(largest)}`)).toEqual(largest);
  });

  it('rejects oversized decompressed payloads', () => {
    // Highly compressible string that expands past the 200KB safety cap.
    const bomb = `?v=1&d=${compressToEncodedURIComponent(JSON.stringify({ v: 1, type: 'goal', title: 'a'.repeat(250_000) }))}`;
    expect(decodeConfig(bomb)).toEqual(fallback);
  });
});
