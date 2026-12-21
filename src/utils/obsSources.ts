/**
 * "Add to OBS": creates the Browser Sources for the overlays, so the URL is never copied and pasted.
 *
 * Safety rules, all enforced here and covered by tests:
 * - it only ever asks OBS for a handful of requests, none of which delete, stream, record or switch scenes;
 * - it only creates or changes sources whose name starts with {@link SOURCE_PREFIX}, and a same-named source
 *   of another kind is left alone;
 * - the URL holds only the overlay's settings, never a token or password.
 */
import { recommendedSize } from '../config/defaults';
import type { WidgetConfig } from '../types/widget';
import { buildWidgetUrl } from './urlState';

/** Every source this app manages starts with this, so it can never touch the user's other sources. */
export const SOURCE_PREFIX = 'VoxelOverlays: ';

const TITLES: Record<WidgetConfig['type'], string> = {
  countdown: 'Countdown',
  social: 'Social',
  goal: 'Goal',
  ticker: 'Ticker',
  alert: 'Alert',
  events: 'Events',
  credits: 'Credits',
};

/** Widgets that receive events from the Studio must keep running while hidden, or they would miss them. */
const KEEP_ALIVE = new Set<WidgetConfig['type']>(['alert', 'events', 'goal']);

export interface OverlaySource {
  name: string;
  url: string;
  width: number;
  height: number;
  /** False lets OBS shut the page down while hidden, which restarts timed widgets when they come back. */
  keepAlive: boolean;
}

/** Describes one widget as a Browser Source. `base` is where widget.html is served from. */
export function overlaySourceFor(config: WidgetConfig, base: string, suffix = ''): OverlaySource {
  const { width, height } = recommendedSize(config);
  return {
    name: `${SOURCE_PREFIX}${TITLES[config.type]}${suffix}`,
    url: buildWidgetUrl(config, base),
    width,
    height,
    keepAlive: KEEP_ALIVE.has(config.type),
  };
}

type Request = (requestType: string, requestData?: object) => Promise<Record<string, unknown>>;

export type SourceStatus = 'created' | 'updated' | 'skipped' | 'failed';

export interface SourceResult {
  name: string;
  status: SourceStatus;
  reason?: string;
}

export interface AddResult {
  /** The scene the sources were added to: the one that is on air. */
  scene: string;
  results: SourceResult[];
}

const BROWSER_KIND = 'browser_source';

const settingsFor = (source: OverlaySource) => ({
  url: source.url,
  width: source.width,
  height: source.height,
  shutdown: !source.keepAlive,
});

const messageOf = (error: unknown) => (error instanceof Error && error.message ? error.message : 'OBS could not do that.');

export async function addOverlaysToObs(request: Request, sources: readonly OverlaySource[]): Promise<AddResult> {
  const stranger = sources.find((s) => !s.name.startsWith(SOURCE_PREFIX));
  if (stranger) throw new Error(`Only sources named "${SOURCE_PREFIX}…" can be added. Refused: ${stranger.name}`);

  const current = await request('GetCurrentProgramScene');
  const scene = current.currentProgramSceneName;
  if (typeof scene !== 'string' || scene === '') throw new Error('OBS did not say which scene is on air.');

  const list = await request('GetInputList');
  const inputs = Array.isArray(list.inputs) ? (list.inputs as { inputName?: unknown; inputKind?: unknown }[]) : [];

  const results: SourceResult[] = [];
  for (const source of sources) {
    try {
      const existing = inputs.find((i) => i.inputName === source.name);
      if (existing && existing.inputKind !== BROWSER_KIND) {
        results.push({ name: source.name, status: 'skipped', reason: 'OBS already has a source with that name that is not a browser source.' });
      } else if (existing) {
        await request('SetInputSettings', { inputName: source.name, inputSettings: settingsFor(source), overlay: true });
        const items = await request('GetSceneItemList', { sceneName: scene });
        const inScene = Array.isArray(items.sceneItems) && (items.sceneItems as { sourceName?: unknown }[]).some((i) => i.sourceName === source.name);
        if (!inScene) await request('CreateSceneItem', { sceneName: scene, sourceName: source.name, sceneItemEnabled: true });
        results.push({ name: source.name, status: 'updated' });
      } else {
        await request('CreateInput', {
          sceneName: scene,
          inputName: source.name,
          inputKind: BROWSER_KIND,
          inputSettings: settingsFor(source),
          sceneItemEnabled: true,
        });
        results.push({ name: source.name, status: 'created' });
      }
    } catch (error) {
      results.push({ name: source.name, status: 'failed', reason: messageOf(error) });
    }
  }
  return { scene, results };
}
