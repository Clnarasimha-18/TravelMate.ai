import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred while rendering this view.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('TravelMate AI ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Something went wrong while loading this section. Please try refreshing the page.';
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; path?: string };
        if (parsed?.error) {
          friendly = parsed.error.includes('Missing or insufficient permissions')
            ? `Access was blocked by database security rules${parsed.path ? ` (${parsed.path})` : ''}. Sign in with an authorized account to continue.`
            : parsed.error;
        }
      } catch {
        // Non-JSON error message; keep friendly fallback copy
      }

      return (
        <div className="flex min-h-[60vh] items-center justify-center bg-canvas px-4 py-12 text-ink">
          <div className="max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-sm">
            <h1 className="font-serif-display text-2xl font-semibold text-ink">
              Unable to display this view
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">{friendly}</p>
            {this.state.message && (
              <details className="mt-3 rounded-lg border border-line bg-canvas px-3 py-2 text-left text-[11px] text-ink-subtle">
                <summary className="cursor-pointer font-medium text-ink-muted">Technical details</summary>
                <pre className="mt-1.5 whitespace-pre-wrap break-words font-mono text-[11px] text-rose-600 dark:text-rose-300">
                  {this.state.message.slice(0, 400)}
                </pre>
              </details>
            )}
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="mt-6 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
