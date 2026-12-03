import { DraftInput } from './DraftInput';

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <span className="block text-xs font-medium text-neutral-400">{label}</span>
      <div className="flex gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          className="h-8 w-9 shrink-0 cursor-pointer rounded border border-neutral-700 bg-transparent"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <DraftInput
          label={`${label} hex`}
          value={value}
          onCommit={(text) => {
            if (!/^#[0-9a-f]{6}$/i.test(text)) return false;
            onChange(text.toLowerCase());
            return true;
          }}
        />
      </div>
    </div>
  );
}
