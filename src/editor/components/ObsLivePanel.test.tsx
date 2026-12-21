import { readFileSync } from 'node:fs';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ObsLive, ObsStatus } from '../state/useObsLive';
import { needsPassword, ObsLivePanel } from './ObsLivePanel';

const live = (status: ObsStatus): ObsLive => ({
  status,
  error: status === 'error' ? 'No connection to OBS.' : '',
  connect: vi.fn(),
  disconnect: vi.fn(),
  emit: () => false,
});
const hasInput = (html: string) => html.includes('aria-label="OBS WebSocket password"');

describe('OBS password field', () => {
  it.each([
    ['off', true],
    ['error', true],
    ['connecting', false],
    ['connected', false],
  ] as const)('is shown for %s: %s', (status, shown) => {
    expect(needsPassword(status)).toBe(shown);
    expect(hasInput(renderToString(<ObsLivePanel live={live(status)} />))).toBe(shown);
  });

  it('always starts empty when it appears', () => {
    expect(renderToString(<ObsLivePanel live={live('off')} />)).toMatch(/aria-label="OBS WebSocket password"[^>]*value=""/);
  });

  it('only offers Disconnect once a connection has been started', () => {
    expect(renderToString(<ObsLivePanel live={live('off')} />)).not.toContain('Disconnect');
    expect(renderToString(<ObsLivePanel live={live('connected')} />)).toContain('Disconnect');
  });

  // A typed password must not outlive the field. React discards a component's state when it leaves the
  // screen, so the value has to live in the field component rather than in the panel that stays mounted.
  it('keeps the typed value in the field component, not in the always-mounted panel', () => {
    const source = readFileSync(new URL('./ObsLivePanel.tsx', import.meta.url), 'utf8');
    const field = source.indexOf('function PasswordField');
    const panel = source.indexOf('export function ObsLivePanel');
    expect(field).toBeGreaterThan(-1);
    expect(panel).toBeGreaterThan(field);
    expect(source.slice(0, field).replace(/import[^\n]*\n/, '')).not.toContain('useState(');
    expect(source.slice(field, panel)).toContain('useState(');
    expect(source.slice(panel)).not.toContain('useState(');
  });

  it('never touches browser storage', () => {
    const source = readFileSync(new URL('./ObsLivePanel.tsx', import.meta.url), 'utf8');
    expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
  });
});
