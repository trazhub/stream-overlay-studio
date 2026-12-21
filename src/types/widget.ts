export const SCHEMA_VERSION = 1 as const;

export const WIDGET_TYPES = ['countdown', 'social', 'goal', 'ticker', 'alert', 'events', 'credits'] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

export const PRESET_IDS = [
  'minimal-dark',
  'neon-cyber',
  'glass',
  'brutalist',
  'cozy-pastel',
  'arcade',
  'synthwave',
  'esports',
  'neon-sign',
  'sticker',
  'hazard',
  'holo',
  'on-air',
  'newsroom',
  'terminal',
  'clean-light',
  'black-gold',
  'ocean',
  'inferno',
  'comic',
] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export const FONT_FAMILIES = [
  'Inter',
  'Poppins',
  'Montserrat',
  'Orbitron',
  'Rajdhani',
  'Space Grotesk',
  'Archivo Black',
  'Nunito',
  'Quicksand',
  'JetBrains Mono',
  'Bebas Neue',
  'Righteous',
  'Russo One',
  'Bungee',
  'Press Start 2P',
  'Permanent Marker',
] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

export const FONT_WEIGHTS = [400, 500, 600, 700, 800] as const;
export type FontWeight = (typeof FONT_WEIGHTS)[number];

export interface Typography {
  fontFamily: FontFamily;
  /** Base size in px. Every widget dimension scales with it. */
  fontSize: number;
  fontWeight: FontWeight;
  /** In em. */
  letterSpacing: number;
  uppercase: boolean;
}

export const SHADOWS = ['none', 'soft', 'glow', 'hard'] as const;
export type ShadowStyle = (typeof SHADOWS)[number];

/** The shape and fill of the panel, beyond its colours. */
export const BOX_STYLES = ['flat', 'gradient', 'slanted', 'double', 'sticker', 'tape', 'pixel', 'holo'] as const;
export type BoxStyle = (typeof BOX_STYLES)[number];

/** Applied to the big text: titles, numbers, handles and ticker messages. */
export const TEXT_EFFECTS = ['none', 'gradient', 'glow', '3d'] as const;
export type TextEffect = (typeof TEXT_EFFECTS)[number];

export interface Theme {
  preset: PresetId | 'custom';
  /** All colours are #rrggbb. */
  textColor: string;
  accentColor: string;
  /** Gradient end colour. */
  accentColor2: string;
  backgroundColor: string;
  /** 0..1 */
  backgroundOpacity: number;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  shadow: ShadowStyle;
  /** Backdrop blur in px. */
  blur: number;
  boxStyle: BoxStyle;
  textEffect: TextEffect;
}

interface BaseConfig<T extends WidgetType> {
  v: typeof SCHEMA_VERSION;
  type: T;
  typography: Typography;
  theme: Theme;
}

export type CountdownTimer =
  | { mode: 'duration'; seconds: number }
  /** Epoch milliseconds. startedAt drives the progress indicator. */
  | { mode: 'target'; targetAt: number; startedAt: number };

export const PROGRESS_STYLES = ['none', 'bar', 'ring'] as const;
export type ProgressStyle = (typeof PROGRESS_STYLES)[number];

export interface CountdownConfig extends BaseConfig<'countdown'> {
  timer: CountdownTimer;
  label: string;
  endMessage: string;
  progress: ProgressStyle;
}

export const SOCIAL_PLATFORMS = ['youtube', 'twitch', 'x', 'instagram', 'discord', 'kick'] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export interface SocialItem {
  platform: SocialPlatform;
  handle: string;
}

export const SOCIAL_TRANSITIONS = ['slide', 'fade', 'pop'] as const;
export type SocialTransition = (typeof SOCIAL_TRANSITIONS)[number];

export const SOCIAL_LAYOUTS = ['pill', 'card', 'minimal'] as const;
export type SocialLayout = (typeof SOCIAL_LAYOUTS)[number];

export interface SocialConfig extends BaseConfig<'social'> {
  items: SocialItem[];
  holdSeconds: number;
  transition: SocialTransition;
  transitionMs: number;
  layout: SocialLayout;
}

export const BAR_STYLES = ['solid', 'gradient'] as const;
export type BarStyle = (typeof BAR_STYLES)[number];

export interface GoalConfig extends BaseConfig<'goal'> {
  /** Identifies which OBS source receives live updates. */
  liveId?: string;
  title: string;
  current: number;
  target: number;
  prefix: string;
  suffix: string;
  barStyle: BarStyle;
  showPercentage: boolean;
  /** Fill animation duration. */
  fillMs: number;
}

export const SEPARATOR_ICONS = ['dot', 'star', 'diamond', 'bolt'] as const;
export type SeparatorIconName = (typeof SEPARATOR_ICONS)[number];

export type TickerSeparator =
  | { kind: 'text'; value: string }
  | { kind: 'icon'; icon: SeparatorIconName };

export interface TickerConfig extends BaseConfig<'ticker'> {
  messages: string[];
  /** Pixels per second. */
  speed: number;
  separator: TickerSeparator;
  badge: { enabled: boolean; text: string };
}

export const ALERT_CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
export type AlertCorner = (typeof ALERT_CORNERS)[number];

export interface AlertConfig extends BaseConfig<'alert'> {
  /** Identifies which OBS source receives this alert. */
  liveId?: string;
  corner: AlertCorner;
  headline: string;
  /** Seconds each alert stays on screen. */
  holdSeconds: number;
  transition: SocialTransition;
  transitionMs: number;
  /** Distance from the canvas edge in px. */
  margin: number;
}

/** A list of the most recent alerts. Live entries come from the Studio; test entries are tagged. */
export interface EventsConfig extends BaseConfig<'events'> {
  /** Identifies which OBS source receives these events. */
  liveId?: string;
  title: string;
  /** How many entries are shown. */
  maxItems: number;
}

export interface CreditSection {
  heading: string;
  names: string[];
}

/** End-of-stream credits, typed in by hand. No account or live data is involved. */
export interface CreditsConfig extends BaseConfig<'credits'> {
  title: string;
  sections: CreditSection[];
  /** Pixels per second. */
  speed: number;
  loop: boolean;
}

export type WidgetConfig =
  | CountdownConfig
  | SocialConfig
  | GoalConfig
  | TickerConfig
  | AlertConfig
  | EventsConfig
  | CreditsConfig;
export type ConfigOf<T extends WidgetType> = Extract<WidgetConfig, { type: T }>;
