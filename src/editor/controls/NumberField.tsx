import { DraftInput } from './DraftInput';
import { Field } from './Field';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

export function NumberField({ label, value, min, max, onChange }: Props) {
  return (
    <Field label={label}>
      <DraftInput
        type="number"
        value={String(value)}
        onCommit={(text) => {
          const n = Number(text);
          if (text.trim() === '' || !Number.isFinite(n) || n < min || n > max) return false;
          onChange(n);
          return true;
        }}
      />
    </Field>
  );
}
