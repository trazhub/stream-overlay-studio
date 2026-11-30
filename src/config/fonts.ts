import type { FontFamily, FontWeight } from '../types/widget';

const ALL: readonly FontWeight[] = [400, 500, 600, 700, 800];
const UP_TO_700: readonly FontWeight[] = [400, 500, 600, 700];

/** Weights Google Fonts actually serves; asking for any other returns HTTP 400. */
export const FONT_AVAILABLE_WEIGHTS: Record<FontFamily, readonly FontWeight[]> = {
  Inter: ALL,
  Poppins: ALL,
  Montserrat: ALL,
  Orbitron: ALL,
  Rajdhani: UP_TO_700,
  'Space Grotesk': UP_TO_700,
  'Archivo Black': [400],
  Nunito: ALL,
  Quicksand: UP_TO_700,
  'JetBrains Mono': ALL,
};

export function nearestWeight(family: FontFamily, wanted: FontWeight): FontWeight {
  return FONT_AVAILABLE_WEIGHTS[family].reduce((best, w) =>
    Math.abs(w - wanted) < Math.abs(best - wanted) ? w : best,
  );
}
