import { useCallback, useEffect, useState } from 'react';
import { defaultConfig, recommendedSize, type Size } from '../../config/defaults';
import { WIDGET_TYPES, type ConfigOf, type WidgetConfig, type WidgetType } from '../../types/widget';
import { withCount, type CountKind } from '../../utils/goalLabels';
import { newLiveId } from '../../utils/liveGoal';
import { sanitizeConfig } from '../../utils/sanitize';

const STORAGE_KEY = 'overlay-studio:v1';

type Configs = { [T in WidgetType]: ConfigOf<T> };

interface StudioState {
  activeType: WidgetType;
  configs: Configs;
  /** Custom preview/OBS size per widget; absent means "use the recommended size". */
  viewports: Partial<Record<WidgetType, Size>>;
}

function savedState(): StudioState {
  const state: StudioState = {
    activeType: 'countdown',
    configs: Object.fromEntries(WIDGET_TYPES.map((t) => [t, defaultConfig(t)])) as Configs,
    viewports: {},
  };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<StudioState> | null;
    if (!saved) return state;
    if (saved.activeType && WIDGET_TYPES.includes(saved.activeType)) state.activeType = saved.activeType;
    for (const type of WIDGET_TYPES) {
      const config = saved.configs?.[type];
      if (config) Object.assign(state.configs, { [type]: sanitizeConfig({ ...config, type }) });
      const size = saved.viewports?.[type];
      if (size && Number.isFinite(size.width) && Number.isFinite(size.height)) state.viewports[type] = size;
    }
  } catch {
    // Corrupt or blocked storage: start from defaults.
  }
  return state;
}

function initialState(): StudioState {
  const state = savedState();
  state.configs.goal.liveId ??= newLiveId();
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

  const config: WidgetConfig = state.configs[state.activeType];
  const customSize = state.viewports[state.activeType];

  const setActiveType = useCallback(
    (activeType: WidgetType) => setState((s) => ({ ...s, activeType })),
    [],
  );

  /** Replaces the config for its own widget type and makes that widget active. */
  const setConfig = useCallback(
    (next: WidgetConfig) =>
      setState((s) => {
        // A reset or an import without an ID keeps the one already used by the OBS source.
        const config = next.type === 'goal' ? { ...next, liveId: next.liveId ?? s.configs.goal.liveId } : next;
        return { ...s, activeType: next.type, configs: { ...s.configs, [next.type]: config } };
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

  /** Applies an automatic count without switching to the goal tab. */
  const setGoalCount = useCallback(
    (current: number, kind: CountKind) =>
      setState((s) => {
        const goal = withCount(s.configs.goal, current, kind);
        return goal === s.configs.goal ? s : { ...s, configs: { ...s.configs, goal } };
      }),
    [],
  );

  const reset = () => {
    setConfig(defaultConfig(state.activeType));
    setViewport(null);
  };

  return {
    config,
    goal: state.configs.goal,
    setGoalCount,
    setConfig,
    setActiveType,
    viewport: customSize ?? recommendedSize(config),
    isCustomViewport: Boolean(customSize),
    setViewport,
    reset,
  };
}
