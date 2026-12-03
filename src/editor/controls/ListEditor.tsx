import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';

interface Props<T> {
  items: T[];
  max: number;
  addLabel: string;
  createItem: () => T;
  onChange: (items: T[]) => void;
  renderItem: (item: T, update: (item: T) => void, index: number) => ReactNode;
}

export function ListEditor<T>({ items, max, addLabel, createItem, onChange, renderItem }: Props<T>) {
  const move = (from: number, to: number) => {
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };

  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="space-y-1.5 rounded-md border border-neutral-800 p-2">
          {renderItem(item, (updated) => onChange(items.map((x, j) => (j === i ? updated : x))), i)}
          <div className="flex justify-end gap-1">
            <button type="button" className="btn px-2!" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}>
              <ArrowUp size={14} />
            </button>
            <button type="button" className="btn px-2!" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>
              <ArrowDown size={14} />
            </button>
            <button type="button" className="btn px-2!" aria-label="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))}>
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      ))}
      <button type="button" className="btn w-full" disabled={items.length >= max} onClick={() => onChange([...items, createItem()])}>
        <Plus size={14} /> {addLabel}
      </button>
    </div>
  );
}
