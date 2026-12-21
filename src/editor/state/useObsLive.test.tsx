import { readFileSync } from 'node:fs';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useObsLive } from './useObsLive';

afterEach(() => vi.unstubAllGlobals());

function Probe() {
  const live = useObsLive([]);
  return <i data-status={live.status} data-error={live.error} />;
}

describe('OBS password is kept in memory only', () => {
  it('does not read, write or remove browser storage, and never auto-connects from a saved value', () => {
    const touched: string[] = [];
    // A leftover value from an earlier version. It must be neither used nor modified.
    const stored = new Map([['overlay-studio:obs-password', 'LEFTOVER-SENTINEL']]);
    const trap = (name: string) => (key: string) => {
      touched.push(`${name}:${key}`);
      return stored.get(key) ?? null;
    };
    vi.stubGlobal('localStorage', { getItem: trap('get'), setItem: trap('set'), removeItem: trap('remove') });
    const sockets: string[] = [];
    vi.stubGlobal(
      'WebSocket',
      class {
        constructor(url: string) {
          sockets.push(url);
        }
      },
    );

    const html = renderToString(<Probe />);

    expect(html).toContain('data-status="off"');
    expect(touched).toEqual([]);
    expect(sockets).toEqual([]);
    expect(stored.get('overlay-studio:obs-password')).toBe('LEFTOVER-SENTINEL');
  });

  it('has no storage access of any kind in its source', () => {
    const source = readFileSync(new URL('./useObsLive.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|obs-password/);
  });
});
