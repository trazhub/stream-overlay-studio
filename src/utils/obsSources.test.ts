import { describe, expect, it, vi } from 'vitest';
import { defaultConfig, recommendedSize } from '../config/defaults';
import { WIDGET_TYPES } from '../types/widget';
import { addOverlaysToObs, overlaySourceFor, SOURCE_PREFIX, type OverlaySource } from './obsSources';
import { decodeConfig } from './urlState';

const BASE = 'https://studio.example.test/';

describe('overlaySourceFor', () => {
  it.each(WIDGET_TYPES)('describes the %s widget as a named Browser Source of its recommended size', (type) => {
    const config = defaultConfig(type);
    const source = overlaySourceFor(config, BASE);
    expect(source.name.startsWith(SOURCE_PREFIX)).toBe(true);
    expect(source.url.startsWith(`${BASE}widget.html?`)).toBe(true);
    expect({ width: source.width, height: source.height }).toEqual(recommendedSize(config));
    expect(decodeConfig(new URL(source.url).search)).toEqual(config);
  });

  it('keeps alert-style sources running while hidden so an alert is never missed', () => {
    expect(overlaySourceFor(defaultConfig('alert'), BASE).keepAlive).toBe(true);
    expect(overlaySourceFor(defaultConfig('events'), BASE).keepAlive).toBe(true);
    expect(overlaySourceFor(defaultConfig('goal'), BASE).keepAlive).toBe(true);
  });

  it('lets timed widgets restart when they are shown again', () => {
    expect(overlaySourceFor(defaultConfig('credits'), BASE).keepAlive).toBe(false);
    expect(overlaySourceFor(defaultConfig('countdown'), BASE).keepAlive).toBe(false);
  });

  it('uses a different name for each widget type', () => {
    const names = WIDGET_TYPES.map((t) => overlaySourceFor(defaultConfig(t), BASE).name);
    expect(new Set(names).size).toBe(WIDGET_TYPES.length);
  });

  it('puts only the overlay settings in the URL', () => {
    const source = overlaySourceFor({ ...defaultConfig('alert'), liveId: 'abc123' }, BASE);
    expect(source.url).not.toMatch(/token|password|secret|access/i);
  });
});

type Reply = Record<string, unknown> | Error;

/** A stand-in for OBS: answers each request type from a table and records every call. */
function fakeObs(replies: Record<string, Reply | ((data: Record<string, unknown>) => Reply)>) {
  const calls: { type: string; data: Record<string, unknown> }[] = [];
  const request = vi.fn(async (type: string, data: object = {}) => {
    calls.push({ type, data: data as Record<string, unknown> });
    const reply = replies[type];
    const value = typeof reply === 'function' ? reply(data as Record<string, unknown>) : reply;
    if (value instanceof Error) throw value;
    return value ?? {};
  });
  return { request, calls, types: () => calls.map((c) => c.type) };
}

const source = (name: string, keepAlive = true): OverlaySource => ({
  name,
  url: `${BASE}widget.html?v=1&d=abc`,
  width: 1920,
  height: 1080,
  keepAlive,
});

describe('addOverlaysToObs', () => {
  it('creates a missing Browser Source in the scene that is on air', async () => {
    const obs = fakeObs({
      GetCurrentProgramScene: { currentProgramSceneName: 'Main' },
      GetInputList: { inputs: [] },
      CreateInput: { sceneItemId: 7 },
    });
    const result = await addOverlaysToObs(obs.request, [source('VoxelOverlays: Alert')]);
    expect(result.scene).toBe('Main');
    expect(result.results).toEqual([{ name: 'VoxelOverlays: Alert', status: 'created' }]);
    expect(obs.calls.find((c) => c.type === 'CreateInput')!.data).toEqual({
      sceneName: 'Main',
      inputName: 'VoxelOverlays: Alert',
      inputKind: 'browser_source',
      inputSettings: { url: `${BASE}widget.html?v=1&d=abc`, width: 1920, height: 1080, shutdown: false },
      sceneItemEnabled: true,
    });
  });

  it('lets a non-persistent source shut down when hidden', async () => {
    const obs = fakeObs({ GetCurrentProgramScene: { currentProgramSceneName: 'Main' }, GetInputList: { inputs: [] } });
    await addOverlaysToObs(obs.request, [source('VoxelOverlays: Credits', false)]);
    const settings = obs.calls.find((c) => c.type === 'CreateInput')!.data.inputSettings as Record<string, unknown>;
    expect(settings.shutdown).toBe(true);
  });

  it('updates a source it made earlier instead of making a duplicate', async () => {
    const obs = fakeObs({
      GetCurrentProgramScene: { currentProgramSceneName: 'Main' },
      GetInputList: { inputs: [{ inputName: 'VoxelOverlays: Alert', inputKind: 'browser_source' }] },
      GetSceneItemList: { sceneItems: [{ sourceName: 'VoxelOverlays: Alert' }] },
    });
    const result = await addOverlaysToObs(obs.request, [source('VoxelOverlays: Alert')]);
    expect(result.results).toEqual([{ name: 'VoxelOverlays: Alert', status: 'updated' }]);
    expect(obs.types()).not.toContain('CreateInput');
    expect(obs.types()).not.toContain('CreateSceneItem');
    const update = obs.calls.find((c) => c.type === 'SetInputSettings')!.data;
    expect(update.overlay).toBe(true);
    expect(update.inputName).toBe('VoxelOverlays: Alert');
  });

  it('puts an existing source into the current scene when it is not there yet', async () => {
    const obs = fakeObs({
      GetCurrentProgramScene: { currentProgramSceneName: 'Main' },
      GetInputList: { inputs: [{ inputName: 'VoxelOverlays: Alert', inputKind: 'browser_source' }] },
      GetSceneItemList: { sceneItems: [{ sourceName: 'Camera' }] },
    });
    const result = await addOverlaysToObs(obs.request, [source('VoxelOverlays: Alert')]);
    expect(result.results[0]!.status).toBe('updated');
    expect(obs.calls.find((c) => c.type === 'CreateSceneItem')!.data).toEqual({
      sceneName: 'Main',
      sourceName: 'VoxelOverlays: Alert',
      sceneItemEnabled: true,
    });
  });

  it("never touches someone else's source that happens to share the name", async () => {
    const obs = fakeObs({
      GetCurrentProgramScene: { currentProgramSceneName: 'Main' },
      GetInputList: { inputs: [{ inputName: 'VoxelOverlays: Alert', inputKind: 'image_source' }] },
    });
    const result = await addOverlaysToObs(obs.request, [source('VoxelOverlays: Alert')]);
    expect(result.results[0]).toMatchObject({ name: 'VoxelOverlays: Alert', status: 'skipped' });
    expect(result.results[0]!.reason).toMatch(/already|not a browser/i);
    expect(obs.types()).toEqual(['GetCurrentProgramScene', 'GetInputList']);
  });

  it('carries on with the other sources when one fails', async () => {
    const obs = fakeObs({
      GetCurrentProgramScene: { currentProgramSceneName: 'Main' },
      GetInputList: { inputs: [] },
      CreateInput: (data) => (data.inputName === 'VoxelOverlays: Alert' ? new Error('OBS said no.') : { sceneItemId: 1 }),
    });
    const result = await addOverlaysToObs(obs.request, [source('VoxelOverlays: Alert'), source('VoxelOverlays: Events')]);
    expect(result.results).toEqual([
      { name: 'VoxelOverlays: Alert', status: 'failed', reason: 'OBS said no.' },
      { name: 'VoxelOverlays: Events', status: 'created' },
    ]);
  });

  it('stops with a clear error when OBS cannot say which scene is on air', async () => {
    const obs = fakeObs({ GetCurrentProgramScene: new Error('OBS is not connected.') });
    await expect(addOverlaysToObs(obs.request, [source('VoxelOverlays: Alert')])).rejects.toThrow('OBS is not connected.');
  });

  it('only ever asks OBS for the few things it needs', async () => {
    const obs = fakeObs({
      GetCurrentProgramScene: { currentProgramSceneName: 'Main' },
      GetInputList: { inputs: [{ inputName: 'VoxelOverlays: Events', inputKind: 'browser_source' }] },
      GetSceneItemList: { sceneItems: [] },
    });
    await addOverlaysToObs(obs.request, [source('VoxelOverlays: Alert'), source('VoxelOverlays: Events')]);
    const allowed = new Set([
      'GetCurrentProgramScene',
      'GetInputList',
      'GetSceneItemList',
      'CreateInput',
      'CreateSceneItem',
      'SetInputSettings',
    ]);
    for (const type of obs.types()) expect(allowed.has(type), `${type} is not an allowed request`).toBe(true);
    expect(obs.types().some((t) => /Remove|Delete|Stream|Record|Scene$/.test(t) && t !== 'GetCurrentProgramScene')).toBe(false);
  });

  it('refuses a source name that is not one of ours', async () => {
    const obs = fakeObs({ GetCurrentProgramScene: { currentProgramSceneName: 'Main' }, GetInputList: { inputs: [] } });
    await expect(addOverlaysToObs(obs.request, [source('My Camera')])).rejects.toThrow(/VoxelOverlays/);
    expect(obs.calls).toHaveLength(0);
  });
});
