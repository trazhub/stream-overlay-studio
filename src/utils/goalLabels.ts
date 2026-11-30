import type { GoalConfig } from '../types/widget';

export type CountKind = 'followers' | 'subscribers';

const LABELS = {
  subscribers: { title: 'Subscriber goal', suffix: 'Subs' },
  followers: { title: 'Follower goal', suffix: 'Followers' },
} as const;

/** Fills in an automatic count. Standard labels follow the source; the user's own text is kept. */
export function withCount(goal: GoalConfig, current: number, kind: CountKind): GoalConfig {
  const other = LABELS[kind === 'followers' ? 'subscribers' : 'followers'];
  const title = goal.title === other.title ? LABELS[kind].title : goal.title;
  const suffix = goal.suffix === other.suffix ? LABELS[kind].suffix : goal.suffix;
  if (current === goal.current && title === goal.title && suffix === goal.suffix) return goal;
  return { ...goal, current, title, suffix };
}
