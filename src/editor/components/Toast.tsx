export function Toast({ message }: { message: string | null }) {
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      {message && (
        <div className="rounded-lg border border-neutral-600 bg-neutral-800 px-4 py-2.5 text-sm shadow-xl">{message}</div>
      )}
    </div>
  );
}
