import { defaultConfig } from '../config/defaults';
import {
  BAR_STYLES,
  BOX_STYLES,
  FONT_FAMILIES,
  FONT_WEIGHTS,
  PRESET_IDS,
  PROGRESS_STYLES,
  SEPARATOR_ICONS,
  SHADOWS,
  SOCIAL_LAYOUTS,
  SOCIAL_PLATFORMS,
  SOCIAL_TRANSITIONS,
  TEXT_EFFECTS,
  WIDGET_TYPES,
  type CountdownTimer,
  type SocialItem,
  type Theme,
  type TickerSeparator,
  type Typography,
  type WidgetConfig,
} from '../types/widget';

export const LIMITS = { items: 12, messages: 20, shortText: 80, longText: 240 } as const;

type Dict = Record<string, unknown>;

const dict = (v: unknown): Dict =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Dict) : {};

const str = (v: unknown, fallback: string, max: number = LIMITS.shortText): string =>
  typeof v === 'string' ? v.slice(0, max) : fallback;

const num = (v: unknown, fallback: number, min: number, max: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

const oneOf = <T extends string | number>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;

const color = (v: unknown, fallback: string): string =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback;

function typography(input: unknown, d: Typography): Typography {
  const o = dict(input);
  return {
    fontFamily: oneOf(o.fontFamily, FONT_FAMILIES, d.fontFamily),
    fontSize: num(o.fontSize, d.fontSize, 10, 96),
    fontWeight: oneOf(o.fontWeight, FONT_WEIGHTS, d.fontWeight),
    letterSpacing: num(o.letterSpacing, d.letterSpacing, -0.05, 0.3),
    uppercase: bool(o.uppercase, d.uppercase),
  };
}

function theme(input: unknown, d: Theme): Theme {
  const o = dict(input);
  return {
    preset: oneOf(o.preset, [...PRESET_IDS, 'custom'] as const, d.preset),
    textColor: color(o.textColor, d.textColor),
    accentColor: color(o.accentColor, d.accentColor),
    accentColor2: color(o.accentColor2, d.accentColor2),
    backgroundColor: color(o.backgroundColor, d.backgroundColor),
    backgroundOpacity: num(o.backgroundOpacity, d.backgroundOpacity, 0, 1),
    borderColor: color(o.borderColor, d.borderColor),
    borderWidth: num(o.borderWidth, d.borderWidth, 0, 12),
    borderRadius: num(o.borderRadius, d.borderRadius, 0, 60),
    shadow: oneOf(o.shadow, SHADOWS, d.shadow),
    blur: num(o.blur, d.blur, 0, 40),
    // Links made before these existed get the plain look they had then.
    boxStyle: oneOf(o.boxStyle, BOX_STYLES, 'flat'),
    textEffect: oneOf(o.textEffect, TEXT_EFFECTS, 'none'),
  };
}

function timer(input: unknown, d: CountdownTimer): CountdownTimer {
  const o = dict(input);
  if (o.mode === 'target' && typeof o.targetAt === 'number' && Number.isFinite(o.targetAt)) {
    const targetAt = num(o.targetAt, 0, 0, 8.64e15);
    return { mode: 'target', targetAt, startedAt: num(o.startedAt, targetAt, 0, targetAt) };
  }
  if (o.mode === 'duration') {
    return { mode: 'duration', seconds: Math.round(num(o.seconds, 300, 1, 359_999)) };
  }
  return d;
}

function socialItems(input: unknown, d: SocialItem[]): SocialItem[] {
  if (!Array.isArray(input)) return d;
  return input.slice(0, LIMITS.items).map((raw) => {
    const o = dict(raw);
    return { platform: oneOf(o.platform, SOCIAL_PLATFORMS, 'youtube'), handle: str(o.handle, '') };
  });
}

function messages(input: unknown, d: string[]): string[] {
  if (!Array.isArray(input)) return d;
  return input
    .filter((m): m is string => typeof m === 'string')
    .slice(0, LIMITS.messages)
    .map((m) => m.slice(0, LIMITS.longText));
}

function separator(input: unknown, d: TickerSeparator): TickerSeparator {
  const o = dict(input);
  if (o.kind === 'text') return { kind: 'text', value: str(o.value, '•', 12) };
  if (o.kind === 'icon') return { kind: 'icon', icon: oneOf(o.icon, SEPARATOR_ICONS, 'dot') };
  return d;
}

/** Turns any value into a valid config, defaulting each bad or missing field on its own. */
export function sanitizeConfig(input: unknown): WidgetConfig {
  const o = dict(input);
  const type = oneOf(o.type, WIDGET_TYPES, 'countdown');
  const style = (d: WidgetConfig) => ({
    typography: typography(o.typography, d.typography),
    theme: theme(o.theme, d.theme),
  });

  switch (type) {
    case 'countdown': {
      const d = defaultConfig(type);
      return {
        v: 1,
        type,
        ...style(d),
        timer: timer(o.timer, d.timer),
        label: str(o.label, d.label),
        endMessage: str(o.endMessage, d.endMessage),
        progress: oneOf(o.progress, PROGRESS_STYLES, d.progress),
      };
    }
    case 'social': {
      const d = defaultConfig(type);
      return {
        v: 1,
        type,
        ...style(d),
        items: socialItems(o.items, d.items),
        holdSeconds: num(o.holdSeconds, d.holdSeconds, 1, 120),
        transition: oneOf(o.transition, SOCIAL_TRANSITIONS, d.transition),
        transitionMs: num(o.transitionMs, d.transitionMs, 100, 2000),
        layout: oneOf(o.layout, SOCIAL_LAYOUTS, d.layout),
      };
    }
    case 'goal': {
      const d = defaultConfig(type);
      const liveId = typeof o.liveId === 'string' && /^[a-z0-9-]{1,40}$/i.test(o.liveId) ? o.liveId : null;
      return {
        v: 1,
        type,
        ...style(d),
        ...(liveId ? { liveId } : {}),
        title: str(o.title, d.title),
        current: num(o.current, d.current, 0, 1e12),
        target: num(o.target, d.target, 1, 1e12),
        prefix: str(o.prefix, d.prefix, 12),
        suffix: str(o.suffix, d.suffix, 12),
        barStyle: oneOf(o.barStyle, BAR_STYLES, d.barStyle),
        showPercentage: bool(o.showPercentage, d.showPercentage),
        fillMs: num(o.fillMs, d.fillMs, 0, 5000),
      };
    }
    case 'ticker': {
      const d = defaultConfig(type);
      const badge = dict(o.badge);
      return {
        v: 1,
        type,
        ...style(d),
        messages: messages(o.messages, d.messages),
        speed: num(o.speed, d.speed, 10, 600),
        separator: separator(o.separator, d.separator),
        badge: {
          enabled: bool(badge.enabled, d.badge.enabled),
          text: str(badge.text, d.badge.text, 24),
        },
      };
    }
  }
}

/** Strict gate for imports: rejects anything that is not recognisably a v1 widget config. */
export function isWidgetConfigShape(input: unknown): boolean {
  const o = dict(input);
  return o.v === 1 && (WIDGET_TYPES as readonly unknown[]).includes(o.type);
}
