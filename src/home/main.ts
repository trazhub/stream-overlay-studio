import { defaultConfig } from '../config/defaults';
import { PRESETS } from '../config/presets';
import type { WidgetType } from '../types/widget';
import { buildWidgetUrl } from '../utils/urlState';

// The examples are the real widget page, so they never drift from what OBS shows.
for (const frame of document.querySelectorAll<HTMLIFrameElement>('iframe[data-widget]')) {
  const config = defaultConfig(frame.dataset.widget as WidgetType);
  const preset = PRESETS.find((p) => p.id === frame.dataset.preset);
  if (preset) {
    // The examples further down each show off a different preset.
    config.theme = { ...preset.theme };
    config.typography = { ...preset.typography, fontSize: config.typography.fontSize };
  } else {
    // The program monitor wears the site's own colours.
    config.theme = { ...config.theme, preset: 'custom', accentColor: '#d9291f', accentColor2: '#d9291f', borderRadius: 2 };
  }
  // Small enough for a phone-width card. Most widgets shrink to fit their frame, the ticker does not.
  config.typography.fontSize = Number(frame.dataset.font) || (config.type === 'ticker' ? 18 : 16);
  frame.src = buildWidgetUrl(config, window.location.href);
}

// The hero preview is laid out at 1920x1080; shrink it to the screen it sits in.
const screen = document.querySelector<HTMLElement>('.stream-screen');
if (screen) {
  new ResizeObserver(([entry]) => {
    if (entry) screen.style.setProperty('--scale', String(entry.contentRect.width / 1920));
  }).observe(screen);
}
