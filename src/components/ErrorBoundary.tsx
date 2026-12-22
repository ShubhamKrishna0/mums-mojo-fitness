import React, { Component, ErrorInfo, ReactNode, ComponentType } from 'react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
}

interface State {
  hasError: boolean;
  error?: Error;
  errorInfo?: ErrorInfo;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('🚨 ErrorBoundary caught error:', error);
    console.error('🚨 ErrorBoundary errorInfo:', errorInfo);
    
    this.props.onError?.(error, errorInfo);

    // Log to our error service
    if (window.loggingService) {
      window.loggingService.logErrorEvent(error, {
        component: 'ErrorBoundary',
        errorInfo: errorInfo.componentStack,
        severity: 'critical'
      });
    }
    
    this.setState({ error, errorInfo });
  }

  handleTryAgain = () => {
    this.setState({ hasError: false, error: undefined, errorInfo: undefined });
  };

  render() {
    if (this.state.hasError) {
      return this.props.fallback || (
        <div className="p-6 bg-red-50 border border-red-200 rounded-2xl max-w-lg mx-auto my-8 text-center shadow-lg">
          <h2 className="text-red-800 font-bold text-lg mb-2">Something went wrong</h2>
          <p className="text-red-600 text-sm mb-4">
            {this.state.error?.message || 'An unexpected error occurred'}
          </p>
          <div className="flex items-center justify-center gap-3 mb-4">
            <button
              type="button"
              onClick={this.handleTryAgain}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl transition-all shadow-md"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => { window.location.href = '/'; }}
              className="px-4 py-2 bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 text-xs font-semibold rounded-xl transition-all"
            >
              Go Home
            </button>
          </div>
          <p className="text-xs text-red-600 mb-2">
            Need assistance? Email us at{' '}
            <a href="mailto:momsfitnessmojo@gmail.com" className="font-semibold underline hover:text-red-800">
              momsfitnessmojo@gmail.com
            </a>
          </p>
          <details className="mt-4 text-xs text-red-500 text-left">
            <summary className="cursor-pointer font-medium">Error Details</summary>
            <pre className="mt-2 p-2 bg-red-100/50 rounded-lg overflow-x-auto whitespace-pre-wrap font-mono text-[11px]">
              {this.state.error?.stack}
            </pre>
          </details>
        </div>
      );
    }

    return this.props.children;
  }
}

// Safe wrapper for any component
export function withErrorBoundary<P extends object>(
  WrappedComponent: ComponentType<P>,
  fallback?: ReactNode
): ComponentType<P> {
  // Assign a display name for better debugging
  const displayName = WrappedComponent.displayName || WrappedComponent.name || 'Component';

  return function WithErrorBoundaryComponent(props: P) {
    return (
      <ErrorBoundary fallback={fallback}>
        <WrappedComponent {...props} />
      </ErrorBoundary>
    );
  };
}