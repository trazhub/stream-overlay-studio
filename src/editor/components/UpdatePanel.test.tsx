import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AppUpdate } from '../../utils/desktop';
import { formatSize, shouldCheckNow, type UpdateState } from '../../utils/appUpdate';
import { UpdateNotice, UpdateSettings } from './UpdatePanel';

const update: AppUpdate = {
  version: '0.3.0',
  notesUrl: 'https://github.com/trazhub/stream-overlay-studio/releases/tag/desktop-v0.3.0',
  size: 3_700_000,
};
const noop = vi.fn();

const notice = (state: UpdateState) =>
  renderToString(<UpdateNotice state={state} onInstall={noop} onNotes={noop} onDismiss={noop} />);
const settings = (state: UpdateState, auto = true, version = '0.2.0') =>
  renderToString(<UpdateSettings version={version} state={state} auto={auto} onAuto={noop} onCheck={noop} />);

describe('formatSize', () => {
  it('shows megabytes with one decimal, and tiny or odd sizes safely', () => {
    expect(formatSize(3_700_000)).toBe('3.7 MB');
    expect(formatSize(3_698_688)).toBe('3.7 MB');
    expect(formatSize(0)).toBe('');
    expect(formatSize(-5)).toBe('');
    expect(formatSize(Number.NaN)).toBe('');
  });
});

describe('update notice', () => {
  it('stays out of the way unless there is something to say', () => {
    for (const state of [{ phase: 'idle' }, { phase: 'checking' }, { phase: 'current' }] as UpdateState[]) {
      expect(notice(state)).toBe('');
    }
  });

  it('announces a new version with its size and offers to install it', () => {
    const html = notice({ phase: 'available', update });
    expect(html).toContain('0.3.0');
    expect(html).toContain('3.7 MB');
    expect(html).toContain('Update now');
    expect(html).toContain('What');
  });

  it('shows progress and no install button while installing', () => {
    const html = notice({ phase: 'installing', update });
    expect(html).toMatch(/Downloading|Installing/);
    expect(html).toContain('restart');
    expect(html).not.toContain('Update now');
  });

  it('explains a failure in plain words and offers to try again', () => {
    const html = notice({ phase: 'error', message: 'The signature of the update is not valid, so it was not installed.', update });
    expect(html).toContain('signature of the update is not valid');
    expect(html).toContain('Try again');
  });

  it('shows a failure to check without offering an install that does not exist', () => {
    const html = notice({ phase: 'error', message: 'Could not reach GitHub.' });
    expect(html).toContain('Could not reach GitHub.');
    expect(html).not.toContain('Update now');
  });

  it('shows release notes only as text, never as markup', () => {
    const html = notice({ phase: 'error', message: '<img src=x onerror=alert(1)>' });
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img');
  });
});

describe('update settings', () => {
  it('shows the installed version and a way to check', () => {
    const html = settings({ phase: 'idle' });
    expect(html).toContain('0.2.0');
    expect(html).toContain('Check for updates');
  });

  it('reflects the automatic-check choice', () => {
    expect(settings({ phase: 'idle' }, true)).toMatch(/type="checkbox"[^>]*checked/);
    expect(settings({ phase: 'idle' }, false)).not.toMatch(/type="checkbox"[^>]*checked/);
  });

  it('reports the result of a check', () => {
    expect(settings({ phase: 'checking' })).toContain('Checking');
    expect(settings({ phase: 'current' })).toContain('latest version');
    expect(settings({ phase: 'available', update })).toContain('0.3.0');
  });

  it('is honest that checking contacts GitHub and that updates must be signed', () => {
    const html = settings({ phase: 'idle' });
    expect(html).toContain('GitHub');
    expect(html).toMatch(/signed/i);
  });

  it('disables the check button while a check or install is running', () => {
    expect(settings({ phase: 'checking' })).toMatch(/<button[^>]*disabled/);
    expect(settings({ phase: 'installing', update })).toMatch(/<button[^>]*disabled/);
    expect(settings({ phase: 'idle' })).not.toMatch(/<button[^>]*disabled/);
  });
});

describe('when to check automatically', () => {
  const HOUR = 3_600_000;

  it('checks the first time, and again only after six hours', () => {
    expect(shouldCheckNow(1_000_000_000, null)).toBe(true);
    expect(shouldCheckNow(1_000_000_000, 1_000_000_000 - 5 * HOUR)).toBe(false);
    expect(shouldCheckNow(1_000_000_000, 1_000_000_000 - 6 * HOUR)).toBe(true);
    expect(shouldCheckNow(1_000_000_000, 1_000_000_000 - 30 * HOUR)).toBe(true);
  });

  it('does not get stuck if the clock was set backwards', () => {
    expect(shouldCheckNow(1_000_000_000, 1_000_000_000 + 10 * HOUR)).toBe(true);
  });
});
