import { FONT_AVAILABLE_WEIGHTS, nearestWeight } from '../config/fonts';
import type { Typography } from '../types/widget';

/** Requests only the selected family and weight from Google Fonts, once. */
export function loadFont({ fontFamily, fontWeight }: Pick<Typography, 'fontFamily' | 'fontWeight'>): void {
  const weight = nearestWeight(fontFamily, fontWeight);
  const id = `gf-${fontFamily.replaceAll(' ', '-')}-${weight}`;
  if (document.getElementById(id)) return;

  const family = fontFamily.replaceAll(' ', '+');
  const axis = FONT_AVAILABLE_WEIGHTS[fontFamily].length > 1 ? `:wght@${weight}` : '';
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${family}${axis}&display=swap`;
  // Offline: drop the tag so a later call can retry; the system fallback stays in use.
  link.onerror = () => link.remove();
  document.head.appendChild(link);
}

export function fontStack(family: Typography['fontFamily']): string {
  return `'${family}', system-ui, sans-serif`;
}
