import { defaultConfig } from '../config/defaults';
import type { WidgetType } from '../types/widget';
import { buildWidgetUrl } from '../utils/urlState';

// The examples are the real widget page, so they never drift from what OBS shows.
for (const frame of document.querySelectorAll<HTMLIFrameElement>('iframe[data-widget]')) {
  const config = defaultConfig(frame.dataset.widget as WidgetType);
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
