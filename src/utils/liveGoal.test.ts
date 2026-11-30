import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../config/defaults';
import type { GoalConfig } from '../types/widget';
import { readLiveEvent } from './liveGoal';
import { obsAuth } from './obsSocket';
import { decodeConfig, encodeConfig } from './urlState';

const goal: GoalConfig = { ...defaultConfig('goal'), liveId: 'abc123', current: 700 };
const event = (value: unknown) => ({ config: JSON.stringify(value) });

describe('live goal', () => {
  it('keeps the live ID through the OBS URL', () => {
    expect(decodeConfig(`?v=1&d=${encodeConfig(goal)}`)).toEqual(goal);
  });

  it('accepts an update for this overlay only', () => {
    expect(readLiveEvent(event(goal), 'abc123')).toEqual(goal);
    expect(readLiveEvent(event(goal), 'other')).toBeNull();
    expect(readLiveEvent(event(defaultConfig('ticker')), 'abc123')).toBeNull();
  });

  it.each([null, {}, { config: 5 }, { config: '{nope' }])('ignores %j', (detail) => {
    expect(readLiveEvent(detail, 'abc123')).toBeNull();
  });

  it('builds the OBS authentication string', async () => {
    const hash = (text: string) => createHash('sha256').update(text).digest('base64');
    expect(await obsAuth('pw', 'salt', 'challenge')).toBe(hash(hash('pwsalt') + 'challenge'));
  });
});
