import { Component, type ReactNode } from 'react';

interface Props {
  /** Silent mode renders nothing on error so an OBS browser source never shows crash UI on stream. */
  silent?: boolean;
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown): void {
    // Keep console telemetry for debugging without exposing stack traces in the UI.
    console.error('VoxelOverlays runtime error:', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    if (this.props.silent) return null;
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-950 p-6 text-neutral-200">
        <div className="max-w-md space-y-4 rounded-xl border border-neutral-800 bg-neutral-900 p-6 text-center">
          <h1 className="text-lg font-bold">Something went wrong</h1>
          <p className="text-sm text-neutral-400">
            The Studio hit an unexpected error. Reload the page, or reset saved drafts if it keeps happening.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className="btn" onClick={() => window.location.reload()}>
              Reload
            </button>
            <button
              type="button"
              className="btn border-red-500/40! text-red-300"
              onClick={() => {
                try {
                  localStorage.removeItem('overlay-studio:v1');
                } catch {
                  // Storage blocked.
                }
                window.location.reload();
              }}
            >
              Reset saved drafts
            </button>
          </div>
        </div>
      </div>
    );
  }
}
