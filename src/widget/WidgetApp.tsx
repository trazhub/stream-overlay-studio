import { useEffect, useState, type CSSProperties } from 'react';
import type { Theme, WidgetConfig } from '../types/widget';
import { LIVE_EVENT, loadLive, readLiveEvent, saveLive } from '../utils/liveGoal';
import { fontStack, loadFont } from '../utils/loadFont';
import { isPreviewMessage, PREVIEW_CHANNEL } from '../utils/previewProtocol';
import { sanitizeConfig } from '../utils/sanitize';
import { decodeConfig } from '../utils/urlState';
import { AlertWidget } from './widgets/AlertWidget';
import { CreditsWidget } from './widgets/CreditsWidget';
import { EventsWidget } from './widgets/EventsWidget';
import { CountdownWidget } from './widgets/CountdownWidget';
import { GoalWidget } from './widgets/GoalWidget';
import { SocialWidget } from './widgets/SocialWidget';
import { TickerWidget } from './widgets/TickerWidget';

function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function shadow(theme: Theme): string {
  switch (theme.shadow) {
    case 'soft':
      return '0 0.25em 0.7em rgba(0, 0, 0, 0.35)';
    case 'glow':
      return `0 0 0.7em ${rgba(theme.accentColor, 0.75)}, inset 0 0 0.5em ${rgba(theme.accentColor, 0.25)}`;
    case 'hard':
      return `0.3em 0.3em 0 ${theme.borderColor}`;
    case 'none':
      return 'none';
  }
}

function cssVariables({ theme, typography }: WidgetConfig): CSSProperties {
  return {
    '--text': theme.textColor,
    '--accent': theme.accentColor,
    '--accent2': theme.accentColor2,
    '--bg': rgba(theme.backgroundColor, theme.backgroundOpacity),
    '--bg-solid': theme.backgroundColor,
    '--border': theme.borderColor,
    '--border-width': `${theme.borderWidth}px`,
    '--radius': `${theme.borderRadius}px`,
    '--shadow': shadow(theme),
    '--blur': theme.blur > 0 ? `blur(${theme.blur}px)` : 'none',
    fontFamily: fontStack(typography.fontFamily),
    fontSize: typography.fontSize,
    fontWeight: typography.fontWeight,
    letterSpacing: `${typography.letterSpacing}em`,
    textTransform: typography.uppercase ? 'uppercase' : 'none',
  } as CSSProperties;
}

function Widget({ config }: { config: WidgetConfig }) {
  switch (config.type) {
    case 'countdown':
      return <CountdownWidget config={config} />;
    case 'social':
      return <SocialWidget config={config} />;
    case 'goal':
      return <GoalWidget config={config} />;
    case 'ticker':
      return <TickerWidget config={config} />;
    case 'alert':
      return <AlertWidget config={config} />;
    case 'events':
      return <EventsWidget config={config} />;
    case 'credits':
      return <CreditsWidget config={config} />;
  }
}

function initialConfig(): WidgetConfig {
  const config = decodeConfig(window.location.search);
  // Not in the Studio preview, which must show exactly what is being edited.
  if (window.parent !== window || config.type !== 'goal' || !config.liveId) return config;
  return loadLive(config.liveId, window.location.search) ?? config;
}

export function WidgetApp() {
  const [config, setConfig] = useState(initialConfig);
  const liveId = config.type === 'goal' ? config.liveId : undefined;

  // Live updates sent through OBS to this Browser Source.
  useEffect(() => {
    if (window.parent !== window || !liveId) return;
    const onLive = (event: Event) => {
      const next = readLiveEvent((event as CustomEvent).detail, liveId);
      if (!next) return;
      saveLive(next, window.location.search);
      setConfig(next);
    };
    window.addEventListener(LIVE_EVENT, onLive);
    return () => window.removeEventListener(LIVE_EVENT, onLive);
  }, [liveId]);

  // Live editing: only the same-origin parent frame (the Studio) may push a config.
  useEffect(() => {
    if (window.parent === window) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== window.location.origin) return;
      if (isPreviewMessage(event.data) && event.data.kind === 'config') {
        setConfig(sanitizeConfig(event.data.config));
      }
    };
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ channel: PREVIEW_CHANNEL, kind: 'ready' }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const { fontFamily, fontWeight } = config.typography;
  useEffect(() => loadFont({ fontFamily, fontWeight }), [fontFamily, fontWeight]);

  return (
    <div
      className={`stage box-${config.theme.boxStyle} text-${config.theme.textEffect}`}
      style={cssVariables(config)}
    >
      <Widget key={config.type} config={config} />
    </div>
  );
}
