import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultConfig } from '../../config/defaults';
import type { ObsLive } from '../state/useObsLive';
import { ActionBar } from './ActionBar';

afterEach(() => vi.unstubAllGlobals());

const obs = (status: ObsLive['status']): ObsLive => ({
  status,
  error: '',
  connect: vi.fn(),
  disconnect: vi.fn(),
  emit: () => false,
  request: vi.fn(async () => ({})),
  desktop: null,
});

function render(status: ObsLive['status']) {
  vi.stubGlobal('window', { location: { hostname: 'studio.example.test', href: 'https://studio.example.test/studio.html' } });
  return renderToString(
    <ActionBar
      config={defaultConfig('alert')}
      viewport={{ width: 1920, height: 1080 }}
      obs={obs(status)}
      sourceSuffix=""
      onImport={vi.fn()}
      onReset={vi.fn()}
      notify={vi.fn()}
    />,
  );
}

describe('action bar', () => {
  it('offers Add to OBS next to Copy OBS URL', () => {
    const html = render('connected');
    expect(html).toContain('Add to OBS');
    expect(html).toContain('Copy OBS URL');
  });

  it('keeps the button available when OBS is not connected, so clicking can explain what to do', () => {
    expect(render('off')).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Add to OBS/s);
    expect(render('off')).not.toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Add to OBS/s);
  });
});
