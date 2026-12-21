import type { ConfigOf, Theme, Typography, WidgetConfig, WidgetType } from '../types/widget';
import { PRESETS } from './presets';

function baseStyle(fontSize: number): { typography: Typography; theme: Theme } {
  const preset = PRESETS[0]!;
  return { typography: { ...preset.typography, fontSize }, theme: { ...preset.theme } };
}

const FACTORIES: { [T in WidgetType]: () => ConfigOf<T> } = {
  countdown: () => ({
    v: 1,
    type: 'countdown',
    ...baseStyle(24),
    timer: { mode: 'duration', seconds: 300 },
    label: 'Starting soon',
    endMessage: "We're live!",
    progress: 'bar',
  }),
  social: () => ({
    v: 1,
    type: 'social',
    ...baseStyle(24),
    items: [
      { platform: 'youtube', handle: '@yourchannel' },
      { platform: 'twitch', handle: 'yourchannel' },
      { platform: 'discord', handle: 'discord.gg/invite' },
    ],
    holdSeconds: 5,
    transition: 'slide',
    transitionMs: 450,
    layout: 'pill',
  }),
  goal: () => ({
    v: 1,
    type: 'goal',
    ...baseStyle(24),
    title: 'Subscriber goal',
    current: 640,
    target: 1000,
    prefix: '',
    suffix: 'Subs',
    barStyle: 'gradient',
    showPercentage: true,
    fillMs: 1200,
  }),
  ticker: () => ({
    v: 1,
    type: 'ticker',
    ...baseStyle(24),
    messages: ['Welcome to the stream!', 'New videos every Friday', 'Type !discord to join the community'],
    speed: 90,
    separator: { kind: 'icon', icon: 'diamond' },
    badge: { enabled: true, text: 'LIVE' },
  }),
  alert: () => ({
    v: 1,
    type: 'alert',
    ...baseStyle(28),
    corner: 'top-right',
    headline: 'New subscriber',
    holdSeconds: 6,
    transition: 'slide',
    transitionMs: 450,
    margin: 40,
  }),
  events: () => ({
    v: 1,
    type: 'events',
    ...baseStyle(22),
    title: 'Recent events',
    maxItems: 5,
  }),
  credits: () => ({
    v: 1,
    type: 'credits',
    ...baseStyle(26),
    title: 'Thanks for watching',
    sections: [
      { heading: 'Top supporters', names: ['Name one', 'Name two', 'Name three'] },
      { heading: 'Moderators', names: ['Mod one', 'Mod two'] },
      { heading: 'Special thanks', names: ['Everyone who dropped by'] },
    ],
    speed: 60,
    loop: false,
  }),
};

export function defaultConfig<T extends WidgetType>(type: T): ConfigOf<T> {
  return FACTORIES[type]();
}

export interface Size {
  width: number;
  height: number;
}

const roundUp = (n: number) => Math.ceil(n / 10) * 10;

/** Recommended OBS Browser Source size. Multipliers are in em of the base font size. */
export function recommendedSize(config: WidgetConfig): Size {
  const em = config.typography.fontSize;
  const size = (w: number, h: number) => ({ width: roundUp(w * em), height: roundUp(h * em) });
  switch (config.type) {
    case 'countdown':
      return config.progress === 'ring' ? size(17, 17) : size(21, 10);
    case 'social':
      if (config.layout === 'card') return size(18, 13);
      return size(24, 6);
    case 'goal':
      return size(30, 9);
    case 'ticker':
      return { width: 1920, height: roundUp(3.4 * em) };
    case 'alert':
      // A full canvas, so the chosen corner is a corner of the stream.
      return { width: 1920, height: 1080 };
    case 'events':
      return size(20, 3.4 + config.maxItems * 2.6);
    case 'credits':
      return { width: roundUp(24 * em), height: 1080 };
  }
}
