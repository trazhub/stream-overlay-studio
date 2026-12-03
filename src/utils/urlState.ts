import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import { defaultConfig } from '../config/defaults';
import { SCHEMA_VERSION, type WidgetConfig } from '../types/widget';
import { isWidgetConfigShape, sanitizeConfig } from './sanitize';

/**
 * Decompression runs before its result can be measured, and its worst case grows with the square of
 * the input, so the input limit is what protects memory. The largest real config is well under it.
 */
const MAX_PAYLOAD_LENGTH = 40_000;
const MAX_DECOMPRESSED_LENGTH = 200_000;

export function encodeConfig(config: WidgetConfig): string {
  return compressToEncodedURIComponent(JSON.stringify(config));
}

/** Accepts a location.search string. Never throws: bad input yields the default countdown. */
export function decodeConfig(search: string): WidgetConfig {
  const fallback = defaultConfig('countdown');
  try {
    const params = new URLSearchParams(search);
    const version = params.get('v');
    const data = params.get('d');
    if (version !== null && version !== String(SCHEMA_VERSION)) return fallback;
    if (!data || data.length > MAX_PAYLOAD_LENGTH) return fallback;

    const raw = decompressFromEncodedURIComponent(data);
    if (!raw || raw.length > MAX_DECOMPRESSED_LENGTH) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return isWidgetConfigShape(parsed) ? sanitizeConfig(parsed) : fallback;
  } catch {
    return fallback;
  }
}

/** Resolves widget.html next to the current page, so sub-path hosting works. */
export function buildWidgetUrl(config: WidgetConfig, pageUrl: string): string {
  const url = new URL('widget.html', pageUrl);
  return `${url.href}?v=${SCHEMA_VERSION}&d=${encodeConfig(config)}`;
}
