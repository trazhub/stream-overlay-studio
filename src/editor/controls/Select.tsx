import { Field } from './Field';

interface Props<T extends string | number> {
  label: string;
  value: T;
  options: readonly T[];
  format?: (option: T) => string;
  onChange: (value: T) => void;
}

const capitalise = (v: string | number) => String(v).replace(/^./, (c) => c.toUpperCase());

export function Select<T extends string | number>({ label, value, options, format = capitalise, onChange }: Props<T>) {
  return (
    <Field label={label}>
      <select
        className="input"
        value={String(value)}
        onChange={(e) => {
          const next = options.find((o) => String(o) === e.target.value);
          if (next !== undefined) onChange(next);
        }}
      >
        {options.map((option) => (
          <option key={option} value={String(option)}>
            {format(option)}
          </option>
        ))}
      </select>
    </Field>
  );
}
