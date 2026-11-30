import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

export function CollapsibleSection({ title, defaultOpen = false, children }: { title: string; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <details open={defaultOpen} className="group border-b border-zinc-800">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold select-none hover:bg-zinc-900">
        {title}
        <ChevronDown size={16} className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 px-4 pb-4">{children}</div>
    </details>
  );
}
