import { LIMITS } from '../../utils/sanitize';
import { Field } from './Field';

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
}

export function TextField({ label, value, onChange, maxLength = LIMITS.shortText }: Props) {
  return (
    <Field label={label}>
      <input className="input" value={value} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}
