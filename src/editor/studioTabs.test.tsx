import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WIDGET_TYPES } from '../types/widget';
import { App } from './App';

afterEach(() => vi.unstubAllGlobals());

/** Browser APIs the Studio touches while rendering, with saved drafts that start on the given tab. */
function stubBrowser(saved: unknown) {
  const data = new Map<string, string>(saved ? [['overlay-studio:v1', JSON.stringify(saved)]] : []);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem() {}, removeItem() {} });
  vi.stubGlobal('window', { location: { href: 'http://localhost/studio.html', origin: 'http://localhost', search: '' } });
}

describe('Studio tabs', () => {
  it.each(WIDGET_TYPES)('renders the Studio on the %s tab', (type) => {
    stubBrowser({ activeType: type });
    expect(() => renderToString(<App />)).not.toThrow();
  });

  it('renders every tab when drafts saved before newer widgets existed are loaded', () => {
    for (const type of WIDGET_TYPES) {
      stubBrowser({ activeType: type, configs: { countdown: { v: 1, type: 'countdown' } } });
      expect(() => renderToString(<App />)).not.toThrow();
    }
  });

  it('lists a tab for every widget type', () => {
    stubBrowser(null);
    const html = renderToString(<App />);
    for (const label of ['Countdown', 'Social', 'Goal', 'Ticker', 'Alert', 'Events', 'Credits']) {
      expect(html).toContain(label);
    }
  });
});
