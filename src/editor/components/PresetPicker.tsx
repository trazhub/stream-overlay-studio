import { PRESETS } from '../../config/presets';
import type { WidgetConfig } from '../../types/widget';

export function PresetPicker({ config, onChange }: { config: WidgetConfig; onChange: (c: WidgetConfig) => void }) {
  return (
    <div className="border-b border-zinc-800 p-4">
      <h2 className="mb-2 text-xs font-medium text-zinc-400">Presets</h2>
      <div className="grid grid-cols-2 gap-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            aria-pressed={config.theme.preset === preset.id}
            title={preset.name}
            className="btn min-w-0 justify-start! gap-1.5! px-2! text-xs! aria-pressed:border-indigo-400!"
            onClick={() =>
              onChange({
                ...config,
                theme: { ...preset.theme },
                typography: { ...preset.typography, fontSize: config.typography.fontSize },
              })
            }
          >
            <span
              className="size-4 shrink-0 rounded-full border-2"
              style={{ background: preset.theme.accentColor, borderColor: preset.theme.backgroundColor }}
            />
            <span className="truncate">{preset.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
