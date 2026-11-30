import { useState } from 'react';

interface Props {
  value: string;
  /** Returns false when the text is not (yet) a valid value. */
  onCommit: (text: string) => boolean;
  type?: 'text' | 'number';
  label?: string;
}

/** Lets the user type freely; commits valid values and reverts invalid ones on blur. */
export function DraftInput({ value, onCommit, type = 'text', label }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="input"
      type={type}
      aria-label={label}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value);
        onCommit(e.target.value);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
