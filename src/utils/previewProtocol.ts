/** Messages between the Studio and the widget.html preview iframe (same origin only). */
export const PREVIEW_CHANNEL = 'overlay-studio';

export type PreviewMessage =
  | { channel: typeof PREVIEW_CHANNEL; kind: 'ready' }
  | { channel: typeof PREVIEW_CHANNEL; kind: 'config'; config: unknown };

export function isPreviewMessage(data: unknown): data is PreviewMessage {
  if (typeof data !== 'object' || data === null) return false;
  const message = data as { channel?: unknown; kind?: unknown };
  return message.channel === PREVIEW_CHANNEL && (message.kind === 'ready' || message.kind === 'config');
}
