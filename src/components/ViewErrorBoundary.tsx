import React from 'react';
import { AlertTriangle, ArrowLeft, RefreshCw } from 'lucide-react';

export interface ViewErrorBoundaryProps {
  viewName: string;
  lang?: 'en' | 'ur';
  resetKey?: string | number;
  onBack?: () => void;
  onRetry?: () => void;
  backLabel?: string;
  retryLabel?: string;
  compact?: boolean;
  children: React.ReactNode;
}

interface ViewErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  retryNonce: number;
}

export class ViewErrorBoundary extends React.Component<ViewErrorBoundaryProps, ViewErrorBoundaryState> {
  constructor(props: ViewErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      retryNonce: 0,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ViewErrorBoundaryState> {
    return {
      hasError: true,
      error: error instanceof Error ? error : new Error(String(error || 'Unexpected error')),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[ViewErrorBoundary:${this.props.viewName}] Render error caught:`, error, info?.componentStack);
  }

  componentDidUpdate(prevProps: ViewErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  private handleRetry = (): void => {
    this.setState((prev) => ({
      hasError: false,
      error: null,
      retryNonce: prev.retryNonce + 1,
    }));
    if (typeof this.props.onRetry === 'function') {
      try {
        this.props.onRetry();
      } catch (err) {
        console.error(`[ViewErrorBoundary:${this.props.viewName}] Retry handler failed:`, err);
      }
    }
  };

  private handleBack = (): void => {
    this.setState({ hasError: false, error: null });
    if (typeof this.props.onBack === 'function') {
      try {
        this.props.onBack();
      } catch (err) {
        console.error(`[ViewErrorBoundary:${this.props.viewName}] Back handler failed:`, err);
      }
    }
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      const isUr = this.props.lang === 'ur';
      const errorMessage =
        this.state.error?.message?.trim() ||
        (isUr ? 'اسکرین لوڈ کرتے وقت غیر متوقع خرابی آئی۔' : 'An unexpected rendering error occurred while opening this view.');

      const backText = this.props.backLabel || (isUr ? 'واپس جائیں' : 'Back');
      const retryText = this.props.retryLabel || (isUr ? 'دوبارہ کوشش کریں' : 'Retry');

      return (
        <div
          role="alert"
          data-testid={`error-boundary-${this.props.viewName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
          className={`w-full rounded-2xl border border-[#d4af37]/45 bg-[#0a2618] text-[#f4efe6] shadow-2xl ${
            this.props.compact ? 'p-4' : 'mx-auto my-6 max-w-lg p-6 sm:p-8'
          }`}
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base sm:text-lg font-extrabold text-[#f3df88]">
                {isUr ? `${this.props.viewName} لوڈ نہ ہو سکا` : `Unable to load ${this.props.viewName}`}
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-[#f4efe6]/75 leading-relaxed">
                {isUr
                  ? 'آپ کا ڈیٹا اور بیلنس محفوظ ہے۔ براہ کرم دوبارہ کوشش کریں یا واپس ہوم پر جائیں۔'
                  : 'Your account data and balance remain safe. Please retry or go back without reloading the app.'}
              </p>
              <div className="mt-3 rounded-xl border border-rose-500/35 bg-rose-950/50 px-3 py-2 text-xs font-mono text-rose-200 break-words">
                {errorMessage}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {this.props.onBack && (
                  <button
                    type="button"
                    onClick={this.handleBack}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/50 bg-[#051a10] px-4 py-2 text-xs font-bold text-[#f3df88] hover:bg-[#0d3320] transition cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{backText}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#f3df88] px-4 py-2 text-xs font-extrabold text-[#051a10] hover:brightness-105 transition cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{retryText}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return <React.Fragment key={this.state.retryNonce}>{this.props.children}</React.Fragment>;
  }
}
