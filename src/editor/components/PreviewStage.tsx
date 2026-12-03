import { RotateCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Size } from '../../config/defaults';
import type { WidgetConfig } from '../../types/widget';
import { isPreviewMessage, PREVIEW_CHANNEL } from '../../utils/previewProtocol';
import { buildWidgetUrl } from '../../utils/urlState';
import { DraftInput } from '../controls/DraftInput';

const BACKGROUNDS = {
  checkerboard: { label: 'Checkerboard', className: 'bg-checkerboard' },
  dark: { label: 'Dark', className: 'bg-neutral-950' },
  bright: { label: 'Bright', className: 'bg-neutral-100' },
  gameplay: { label: 'Gameplay', className: 'bg-gameplay' },
} as const;

type Background = keyof typeof BACKGROUNDS;

interface Props {
  config: WidgetConfig;
  viewport: Size;
  isCustomViewport: boolean;
  onViewportChange: (size: Size | null) => void;
}

/** The real widget.html. It loads once from a URL, then receives edits by postMessage. */
function PreviewFrame({ config, viewport }: { config: WidgetConfig; viewport: Size }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [src] = useState(() => buildWidgetUrl(config, window.location.href));
  const latest = useRef(config);

  const send = useCallback(() => {
    frame.current?.contentWindow?.postMessage(
      { channel: PREVIEW_CHANNEL, kind: 'config', config: latest.current },
      window.location.origin,
    );
  }, []);

  useEffect(() => {
    latest.current = config;
    send();
  }, [config, send]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== window.location.origin) return;
      if (isPreviewMessage(event.data) && event.data.kind === 'ready') send();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [send]);

  return (
    <iframe
      ref={frame}
      src={src}
      title="Widget preview"
      // Same-origin is needed for module scripts and messaging; this is our own page.
      sandbox="allow-scripts allow-same-origin"
      // A color-scheme mismatch would make Chromium paint the frame opaque.
      style={{ width: viewport.width, height: viewport.height, border: 0, display: 'block', colorScheme: 'normal' }}
    />
  );
}

export function PreviewStage({ config, viewport, isCustomViewport, onViewportChange }: Props) {
  const [background, setBackground] = useState<Background>('checkerboard');
  const [restart, setRestart] = useState(0);
  const [scale, setScale] = useState(1);
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = area.current!;
    const measure = () =>
      setScale(
        Math.min(1, (element.clientWidth - 32) / viewport.width, (element.clientHeight - 32) / viewport.height),
      );
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [viewport.width, viewport.height]);

  const dimension = (key: keyof Size, label: string) => (
    <div className="w-20">
      <DraftInput
        type="number"
        label={label}
        value={String(viewport[key])}
        onCommit={(text) => {
          const n = Math.round(Number(text));
          if (n < 50 || n > 4000) return false;
          onViewportChange({ ...viewport, [key]: n });
          return true;
        }}
      />
    </div>
  );

  return (
    <main className="order-1 flex h-[55vh] min-w-0 flex-col md:order-2 md:h-auto md:flex-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-neutral-800 bg-neutral-900 px-4 py-2">
        <span className="label-caps flex items-center gap-2">
          <span className="size-2 rounded-full bg-tally" aria-hidden="true" />
          Preview
        </span>
        <div className="flex gap-1" role="group" aria-label="Preview background">
          {(Object.keys(BACKGROUNDS) as Background[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={background === key}
              className="btn aria-pressed:border-tally! aria-pressed:bg-tally/20"
              onClick={() => setBackground(key)}
            >
              {BACKGROUNDS[key].label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-sm text-neutral-400">
          {dimension('width', 'Viewport width')}×{dimension('height', 'Viewport height')}
          <button type="button" className="btn" disabled={!isCustomViewport} onClick={() => onViewportChange(null)}>
            Recommended
          </button>
        </div>
        <button type="button" className="btn ml-auto" onClick={() => setRestart((n) => n + 1)}>
          <RotateCw size={14} /> Restart
        </button>
      </div>
      <div ref={area} className={`relative min-h-0 flex-1 overflow-hidden ${BACKGROUNDS[background].className}`}>
        <div
          className="absolute top-1/2 left-1/2 outline-1 outline-dashed outline-neutral-500/60"
          style={{
            width: viewport.width,
            height: viewport.height,
            transform: `translate(-50%, -50%) scale(${Math.max(0.05, scale)})`,
          }}
        >
          <PreviewFrame key={restart} config={config} viewport={viewport} />
        </div>
        <span className="absolute right-2 bottom-2 rounded bg-black/60 px-2 py-0.5 font-mono text-xs text-neutral-300">
          {Math.round(scale * 100)}%
        </span>
      </div>
    </main>
  );
}
