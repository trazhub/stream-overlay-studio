import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ChannelIdentity } from '../../utils/youtubeChannel';
import type { ObsLive } from '../state/useObsLive';
import type { IdentityView, SubscriberAlerts } from '../state/useSubscriberAlerts';
import { AlertPanel } from './AlertPanel';

const obs: ObsLive = { status: 'off', error: '', connect: vi.fn(), disconnect: vi.fn(), emit: () => false, request: vi.fn(async () => ({})), desktop: null };

function render(identity: IdentityView, expected = '') {
  const alerts: SubscriberAlerts = {
    configured: true,
    status: 'watching',
    error: '',
    checkedAt: null,
    missed: 0,
    sent: 0,
    identity,
    expected,
    setExpected: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    sendTest: () => false,
  };
  return renderToString(<AlertPanel alerts={alerts} obs={obs} />);
}

const done = (identity: ChannelIdentity): IdentityView => ({ state: 'done', identity });
const channel = { id: 'UC123', title: 'Void3dTraz', handle: '@void3dtraz' };

describe('signed-in channel indicator', () => {
  it('is hidden until a token exists', () => {
    expect(render({ state: 'idle' })).not.toContain('Signed-in channel');
  });

  it('shows the channel name, handle and ID', () => {
    const html = render(done({ kind: 'ok', channel }));
    expect(html).toContain('Signed-in channel');
    expect(html).toContain('Void3dTraz');
    expect(html).toContain('@void3dtraz');
    expect(html).toContain('UC123');
  });

  it('says it is checking, and warns when it could not confirm', () => {
    expect(render({ state: 'checking' })).toContain('Checking which channel');
    expect(render({ state: 'unverified' })).toContain('Could not confirm which channel');
  });

  it('warns when the account has no channel', () => {
    expect(render(done({ kind: 'none' }))).toContain('no YouTube channel');
  });

  it('lists every channel when the answer is ambiguous and does not pick one', () => {
    const html = render(
      done({ kind: 'ambiguous', channels: [channel, { id: 'UC999', title: 'Other', handle: '' }] }),
    );
    expect(html).toContain('more than one channel');
    expect(html).toContain('UC123');
    expect(html).toContain('UC999');
  });

  it('confirms a match and flags a mismatch against the expected channel', () => {
    expect(render(done({ kind: 'ok', channel }), '@Void3dTraz')).toContain('Matches the channel you expected');
    expect(render(done({ kind: 'ok', channel }), '@somebodyelse')).toContain('NOT the channel you expected');
  });

  it('cannot confirm an expected channel when the identity is ambiguous', () => {
    expect(render(done({ kind: 'ambiguous', channels: [] }), '@Void3dTraz')).toContain('cannot be compared');
  });

  it('shows channel names as text, never as markup', () => {
    const html = render(done({ kind: 'ok', channel: { ...channel, title: '<img src=x onerror=alert(1)>' } }));
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img');
  });
});
