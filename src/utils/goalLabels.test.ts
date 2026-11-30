import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../config/defaults';
import { withCount } from './goalLabels';

const goal = defaultConfig('goal');

describe('withCount', () => {
  it('switches the standard labels to match the source, and back', () => {
    const twitch = withCount(goal, 5, 'followers');
    expect(twitch).toMatchObject({ current: 5, title: 'Follower goal', suffix: 'Followers' });
    expect(withCount(twitch, 9, 'subscribers')).toMatchObject({ current: 9, title: 'Subscriber goal', suffix: 'Subs' });
  });

  it('keeps text the user wrote', () => {
    const custom = { ...goal, title: 'Road to 100', suffix: 'fans' };
    expect(withCount(custom, 5, 'followers')).toMatchObject({ title: 'Road to 100', suffix: 'fans' });
  });

  it('returns the same object when nothing changes', () => {
    expect(withCount(goal, goal.current, 'subscribers')).toBe(goal);
  });
});
