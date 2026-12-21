import { Copy, Download, MonitorPlay, RotateCcw, Upload } from 'lucide-react';
import { useRef } from 'react';
import type { Size } from '../../config/defaults';
import { overlayBase } from '../../config/overlays';
import type { WidgetConfig } from '../../types/widget';
import { getDesktopBridge } from '../../utils/desktop';
import { addOverlaysToObs, overlaySourceFor, type SourceResult } from '../../utils/obsSources';
import { isWidgetConfigShape, sanitizeConfig } from '../../utils/sanitize';
import { buildWidgetUrl } from '../../utils/urlState';
import type { ObsLive } from '../state/useObsLive';

interface Props {
  config: WidgetConfig;
  viewport: Size;
  obs: ObsLive;
  /** Tells apart sources of the same kind, such as the two goals. */
  sourceSuffix: string;
  onImport: (config: WidgetConfig) => void;
  onReset: () => void;
  notify: (message: string) => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** One plain sentence about what Add to OBS did. */
function describe(scene: string, [result]: SourceResult[]): string {
  if (!result) return 'Nothing was added.';
  switch (result.status) {
    case 'created':
      return `Added "${result.name}" to your "${scene}" scene. Move it where you want it in OBS.`;
    case 'updated':
      return `Updated "${result.name}" in OBS with your latest changes.`;
    default:
      return `"${result.name}" was not added. ${result.reason ?? ''}`.trim();
  }
}

export function ActionBar({ config, viewport, obs, sourceSuffix, onImport, onReset, notify }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const isLocal = ['localhost', '127.0.0.1', ''].includes(window.location.hostname);

  // OBS has to be able to open the link, so the desktop app uses the public site's address.
  const base = overlayBase(getDesktopBridge() !== null, window.location.href);

  const addToObs = async () => {
    if (obs.status !== 'connected') {
      notify('Connect OBS first, in "Live updates in OBS" on the left. Then Add to OBS puts this overlay in your scene.');
      return;
    }
    try {
      const { scene, results } = await addOverlaysToObs(obs.request, [overlaySourceFor(config, base, sourceSuffix)]);
      notify(describe(scene, results));
    } catch (error) {
      notify(error instanceof Error ? error.message : 'OBS could not add the overlay.');
    }
  };

  const copyUrl = async () => {
    const url = buildWidgetUrl(config, base);
    if (await copyText(url)) {
      notify(`Copied. In OBS set the Browser Source to ${viewport.width} × ${viewport.height}.`);
    } else {
      window.prompt('Copy this OBS URL:', url);
    }
  };

  const exportJson = () => {
    const href = URL.createObjectURL(new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = href;
    link.download = `${config.type}-overlay.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const importJson = async (file: File) => {
    try {
      if (file.size > 100_000) throw new Error('too large');
      const parsed: unknown = JSON.parse(await file.text());
      if (!isWidgetConfigShape(parsed)) throw new Error('not a widget config');
      onImport(sanitizeConfig(parsed));
      notify('Config imported.');
    } catch {
      notify('That file is not a valid v1 overlay config.');
    }
  };

  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-neutral-800 bg-neutral-900 px-4 py-2.5">
      <h1 className="label-caps mr-auto text-sm! text-neutral-100">
        <a href="./" className="inline-flex items-center gap-2.5 hover:opacity-90">
          <img src="./logo.svg" width={24} height={24} alt="" aria-hidden="true" className="size-6 shrink-0" />
          <span>VoxelOverlays</span>
        </a>
      </h1>
      {isLocal && <span className="text-xs text-amber-400">Local URL: works only while this server runs.</span>}
      <span className="font-mono text-xs text-neutral-500">
        OBS size {viewport.width} × {viewport.height}
      </span>
      <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
        <Upload size={14} /> Import
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void importJson(file);
        }}
      />
      <button type="button" className="btn" onClick={exportJson}>
        <Download size={14} /> Export
      </button>
      <button
        type="button"
        className="btn"
        onClick={() => {
          if (window.confirm(`Reset the ${config.type} widget to its defaults?`)) onReset();
        }}
      >
        <RotateCcw size={14} /> Reset Defaults
      </button>
      <button type="button" className="btn" onClick={() => void addToObs()}>
        <MonitorPlay size={14} /> Add to OBS
      </button>
      <button type="button" className="btn border-tally! bg-tally! font-semibold text-white hover:bg-tally-hover!" onClick={() => void copyUrl()}>
        <Copy size={14} /> Copy OBS URL
      </button>
    </header>
  );
}
