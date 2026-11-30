import { defaultConfig } from '../config/defaults';
import type { WidgetType } from '../types/widget';
import { buildWidgetUrl } from '../utils/urlState';

// The examples are the real widget page, so they never drift from what OBS shows.
for (const frame of document.querySelectorAll<HTMLIFrameElement>('iframe[data-widget]')) {
  const config = defaultConfig(frame.dataset.widget as WidgetType);
  // Small enough for a phone-width card.
  config.typography.fontSize = config.type === 'ticker' ? 18 : 16;
  frame.src = buildWidgetUrl(config, window.location.href);
}
