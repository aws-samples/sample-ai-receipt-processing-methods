/**
 * Lazy Loading Utilities
 * Provides route-based code splitting with error boundaries
 */

import React, { Suspense, lazy, ComponentType } from 'react';
import LoadingSpinner from '../components/LoadingSpinner';

// Error boundary for lazy loaded components
class LazyErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback?: React.ReactNode },
  { hasError: boolean; error?: Error }
> {
  constructor(props: { children: React.ReactNode; fallback?: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Lazy component loading error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback || (
        <div className="flex flex-col items-center justify-center p-8 text-center">
          <div className="text-red-500 mb-4">
            <svg className="w-12 h-12 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Failed to load component</h3>
          <p className="text-gray-600 mb-4">There was an error loading this part of the application.</p>
          <button
            onClick={() => window.location.reload()}
            className="btn btn-primary"
          >
            Reload Page
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

// Code splitting utility for route-based splitting
export const createRouteComponent = (
  importFn: () => Promise<{ default: ComponentType<any> }>,
  preloadCondition?: () => boolean
) => {
  const LazyComponent = lazy(importFn);
  
  // Preload if condition is met
  if (preloadCondition?.()) {
    importFn();
  }

  return (props: any) => (
    <LazyErrorBoundary>
      <Suspense 
        fallback={
          <div className="min-h-screen flex items-center justify-center">
            <LoadingSpinner size="lg" message="Loading page..." />
          </div>
        }
      >
        <LazyComponent {...props} />
      </Suspense>
    </LazyErrorBoundary>
  );
};
