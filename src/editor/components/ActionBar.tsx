import { Copy, Download, RotateCcw, Upload } from 'lucide-react';
import { useRef } from 'react';
import type { Size } from '../../config/defaults';
import type { WidgetConfig } from '../../types/widget';
import { isWidgetConfigShape, sanitizeConfig } from '../../utils/sanitize';
import { buildWidgetUrl } from '../../utils/urlState';

interface Props {
  config: WidgetConfig;
  viewport: Size;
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

export function ActionBar({ config, viewport, onImport, onReset, notify }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const isLocal = ['localhost', '127.0.0.1', ''].includes(window.location.hostname);

  const copyUrl = async () => {
    const url = buildWidgetUrl(config, window.location.href);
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
    <header className="flex flex-wrap items-center gap-2 border-b border-zinc-800 px-4 py-2.5">
      <h1 className="mr-auto text-sm font-bold tracking-tight">
        <a href="./" className="inline-flex items-center gap-2 hover:opacity-90">
          <img src="./logo.svg" width={24} height={24} alt="" aria-hidden="true" className="size-6 shrink-0" />
          <span>
            Voxel<span className="bg-gradient-to-r from-indigo-400 via-fuchsia-400 to-amber-300 bg-clip-text text-transparent">Overlays</span>
          </span>
        </a>
      </h1>
      {isLocal && <span className="text-xs text-amber-400">Local URL: works only while this server runs.</span>}
      <span className="text-xs text-zinc-500">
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
      <button type="button" className="btn border-indigo-500! bg-indigo-600 font-semibold text-white hover:bg-indigo-500!" onClick={() => void copyUrl()}>
        <Copy size={14} /> Copy OBS URL
      </button>
    </header>
  );
}
