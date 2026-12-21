import { useCallback, useEffect, useMemo, useState } from 'react';
import { defaultConfig, recommendedSize, type Size } from '../../config/defaults';
import { WIDGET_TYPES, type ConfigOf, type WidgetConfig, type WidgetType } from '../../types/widget';
import { withCount, type CountKind } from '../../utils/goalLabels';
import { newLiveId } from '../../utils/liveGoal';
import { sanitizeConfig } from '../../utils/sanitize';

const STORAGE_KEY = 'overlay-studio:v1';

type Configs = { [T in WidgetType]: ConfigOf<T> };
type GoalConfig = ConfigOf<'goal'>;

/** There are two goals, so two platforms can be on screen together. */
export type GoalSlot = 0 | 1;
export const GOAL_SOURCES = ['manual', 'twitch', 'youtube', 'kick'] as const;
export type GoalSource = (typeof GOAL_SOURCES)[number];

interface StudioState {
  activeType: WidgetType;
  configs: Configs;
  /** Custom preview/OBS size per widget; absent means "use the recommended size". */
  viewports: Partial<Record<WidgetType, Size>>;
  /** Goal 1 is configs.goal. */
  goal2: GoalConfig;
  goalSlot: GoalSlot;
  /** Where each goal's Current comes from. */
  goalSources: [GoalSource, GoalSource];
  /** Whether each goal counts followers or subscribers. */
  goalKinds: [CountKind, CountKind];
}

/** YouTube and Kick offer no follower count. */
export const sourceSupports = (source: GoalSource, kind: CountKind) =>
  kind === 'subscribers' || source === 'manual' || source === 'twitch';

/** Drafts from before goals had a type: Twitch meant followers. */
const earlierKind = (source: GoalSource, goal: GoalConfig): CountKind =>
  source === 'twitch' || goal.suffix === 'Followers' ? 'followers' : 'subscribers';

const goalIn = (s: StudioState, slot: GoalSlot): GoalConfig => (slot === 0 ? s.configs.goal : s.goal2);

const withGoal = (s: StudioState, slot: GoalSlot, goal: GoalConfig): StudioState =>
  slot === 0 ? { ...s, configs: { ...s.configs, goal } } : { ...s, goal2: goal };

/** Drafts from before goals had a source keep whichever automatic count was switched on. */
function earlierSource(): GoalSource {
  try {
    if (localStorage.getItem('overlay-studio:twitch-token')) return 'twitch';
    if (localStorage.getItem('overlay-studio:youtube')) return 'youtube';
  } catch {
    // Blocked storage: nothing was switched on.
  }
  return 'manual';
}

function savedState(): StudioState {
  const state: StudioState = {
    activeType: 'countdown',
    configs: Object.fromEntries(WIDGET_TYPES.map((t) => [t, defaultConfig(t)])) as Configs,
    viewports: {},
    goal2: defaultConfig('goal'),
    goalSlot: 0,
    goalSources: [earlierSource(), 'manual'],
    goalKinds: ['subscribers', 'subscribers'],
  };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<StudioState> | null;
    if (!saved) return { ...state, goalKinds: [earlierKind(state.goalSources[0], state.configs.goal), 'subscribers'] };
    if (saved.activeType && WIDGET_TYPES.includes(saved.activeType)) state.activeType = saved.activeType;
    for (const type of WIDGET_TYPES) {
      const config = saved.configs?.[type];
      if (config) Object.assign(state.configs, { [type]: sanitizeConfig({ ...config, type }) });
      const size = saved.viewports?.[type];
      if (size && Number.isFinite(size.width) && Number.isFinite(size.height)) {
        state.viewports[type] = {
          width: Math.min(4000, Math.max(50, Math.round(size.width))),
          height: Math.min(4000, Math.max(50, Math.round(size.height))),
        };
      }
    }
    if (saved.goal2) state.goal2 = sanitizeConfig({ ...saved.goal2, type: 'goal' }) as GoalConfig;
    if (saved.goalSlot === 1) state.goalSlot = 1;
    if (Array.isArray(saved.goalSources)) {
      const valid = (v: unknown): GoalSource => GOAL_SOURCES.find((source) => source === v) ?? 'manual';
      state.goalSources = [valid(saved.goalSources[0]), valid(saved.goalSources[1])];
    }
    const kind = (slot: GoalSlot): CountKind => {
      const value = saved.goalKinds?.[slot];
      const source = state.goalSources[slot];
      const chosen =
        value === 'followers' || value === 'subscribers' ? value : earlierKind(source, goalIn(state, slot));
      return sourceSupports(source, chosen) ? chosen : 'subscribers';
    };
    state.goalKinds = [kind(0), kind(1)];
  } catch {
    // Corrupt or blocked storage: start from defaults.
  }
  return state;
}

function initialState(): StudioState {
  const state = savedState();
  state.configs.goal.liveId ??= newLiveId();
  state.configs.alert.liveId ??= newLiveId();
  state.configs.events.liveId ??= newLiveId();
  // Each goal needs its own ID, or both OBS sources would show the same one.
  if (!state.goal2.liveId || state.goal2.liveId === state.configs.goal.liveId) state.goal2.liveId = newLiveId();
  return state;
}

export function useStudioState() {
  const [state, setState] = useState(initialState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage full or blocked: drafts are simply not kept.
    }
  }, [state]);

  const config: WidgetConfig =
    state.activeType === 'goal' ? goalIn(state, state.goalSlot) : state.configs[state.activeType];
  const goals = useMemo<[GoalConfig, GoalConfig]>(
    () => [state.configs.goal, state.goal2],
    [state.configs.goal, state.goal2],
  );
  const customSize = state.viewports[state.activeType];

  const setActiveType = useCallback(
    (activeType: WidgetType) => setState((s) => ({ ...s, activeType })),
    [],
  );

  /** Replaces the config for its own widget type (for goals, the selected one) and makes it active. */
  const setConfig = useCallback(
    (next: WidgetConfig) =>
      setState((s) => {
        if (next.type === 'alert') {
          // A reset keeps the ID this alert's OBS source uses, unless an import brings its own.
          const liveId = next.liveId ?? s.configs.alert.liveId;
          return { ...s, activeType: 'alert', configs: { ...s.configs, alert: { ...next, liveId } } };
        }
        if (next.type === 'events') {
          const liveId = next.liveId ?? s.configs.events.liveId;
          return { ...s, activeType: 'events', configs: { ...s.configs, events: { ...next, liveId } } };
        }
        if (next.type !== 'goal') {
          return { ...s, activeType: next.type, configs: { ...s.configs, [next.type]: next } };
        }
        // A reset or an import keeps the ID this goal's OBS source uses, unless it brings its own.
        const own = goalIn(s, s.goalSlot).liveId;
        const taken = goalIn(s, s.goalSlot === 0 ? 1 : 0).liveId;
        const liveId = next.liveId && next.liveId !== taken ? next.liveId : own;
        return { ...withGoal(s, s.goalSlot, { ...next, liveId }), activeType: 'goal' };
      }),
    [],
  );

  const setGoalSlot = useCallback((goalSlot: GoalSlot) => setState((s) => ({ ...s, goalSlot })), []);

  const setGoalSource = useCallback(
    (source: GoalSource) =>
      setState((s) => {
        const goalSources: [GoalSource, GoalSource] = [...s.goalSources];
        goalSources[s.goalSlot] = source;
        return { ...s, goalSources };
      }),
    [],
  );

  const setViewport = useCallback(
    (size: Size | null) =>
      setState((s) => {
        const viewports = { ...s.viewports };
        if (size) viewports[s.activeType] = size;
        else delete viewports[s.activeType];
        return { ...s, viewports };
      }),
    [],
  );

  /** Sets what the selected goal counts, and drops a source that cannot provide it. */
  const setGoalKind = useCallback(
    (kind: CountKind) =>
      setState((s) => {
        const slot = s.goalSlot;
        const goalKinds: [CountKind, CountKind] = [...s.goalKinds];
        const goalSources: [GoalSource, GoalSource] = [...s.goalSources];
        goalKinds[slot] = kind;
        if (!sourceSupports(goalSources[slot], kind)) goalSources[slot] = 'manual';
        const before = goalIn(s, slot);
        return { ...withGoal(s, slot, withCount(before, before.current, kind)), goalKinds, goalSources };
      }),
    [],
  );

  /** Applies an automatic count without switching to the goal tab. */
  const setGoalCount = useCallback(
    (slot: GoalSlot, current: number, kind: CountKind) =>
      setState((s) => {
        const before = goalIn(s, slot);
        const goal = withCount(before, current, kind);
        return goal === before ? s : withGoal(s, slot, goal);
      }),
    [],
  );

  const reset = () => {
    const fresh = defaultConfig(state.activeType);
    setConfig(fresh.type === 'goal' ? withCount(fresh, fresh.current, state.goalKinds[state.goalSlot]) : fresh);
    setViewport(null);
  };

  return {
    config,
    goals,
    // Alerts go to every overlay that shows them.
    alertLiveIds: useMemo(
      () => [state.configs.alert.liveId, state.configs.events.liveId].filter((id): id is string => Boolean(id)),
      [state.configs.alert.liveId, state.configs.events.liveId],
    ),
    goalSlot: state.goalSlot,
    setGoalSlot,
    goalSources: state.goalSources,
    setGoalSource,
    goalKinds: state.goalKinds,
    setGoalKind,
    setGoalCount,
    setConfig,
    setActiveType,
    viewport: customSize ?? recommendedSize(config),
    isCustomViewport: Boolean(customSize),
    setViewport,
    reset,
  };
}
