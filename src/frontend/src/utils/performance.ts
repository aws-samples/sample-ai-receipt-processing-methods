/**
 * Performance Monitoring Utilities
 * Monitors API response times and component render performance
 */

import { useEffect, useRef } from 'react';

// Simple performance monitor for API calls and renders
class PerformanceMonitor {
  private static instance: PerformanceMonitor;
  private metrics: Map<string, number> = new Map();

  static getInstance(): PerformanceMonitor {
    if (!PerformanceMonitor.instance) {
      PerformanceMonitor.instance = new PerformanceMonitor();
    }
    return PerformanceMonitor.instance;
  }

  // Measure API response time
  measureApiCall<T>(apiCall: () => Promise<T>, endpoint: string): Promise<T> {
    const startTime = performance.now();
    
    return apiCall().then((result) => {
      const endTime = performance.now();
      const responseTime = endTime - startTime;
      
      this.metrics.set(`api_${endpoint}`, responseTime);
      
      // Log slow API calls
      if (responseTime > 3000) {
        console.warn(`Slow API call: ${endpoint} took ${responseTime.toFixed(2)}ms`);
      }
      
      return result;
    }).catch((error) => {
      const endTime = performance.now();
      const responseTime = endTime - startTime;
      this.metrics.set(`api_${endpoint}_error`, responseTime);
      throw error;
    });
  }

  // Measure component render time
  measureRender(componentName: string, renderFn: () => void): void {
    const startTime = performance.now();
    renderFn();
    const endTime = performance.now();
    const renderTime = endTime - startTime;
    
    this.metrics.set(`render_${componentName}`, renderTime);
    
    // Log slow renders (60fps = 16.67ms per frame)
    if (renderTime > 16) {
      console.warn(`Slow render: ${componentName} took ${renderTime.toFixed(2)}ms`);
    }
  }

  // Get current metrics
  getMetrics(): Record<string, number> {
    const metricsObj: Record<string, number> = {};
    this.metrics.forEach((value, key) => {
      metricsObj[key] = value;
    });
    return metricsObj;
  }
}

// React hook for performance monitoring
export const usePerformanceMonitor = (componentName: string) => {
  const monitor = PerformanceMonitor.getInstance();
  const renderStartTime = useRef<number>();

  useEffect(() => {
    renderStartTime.current = performance.now();
  });

  useEffect(() => {
    if (renderStartTime.current) {
      const renderTime = performance.now() - renderStartTime.current;
      if (renderTime > 16) {
        console.warn(`${componentName} render: ${renderTime.toFixed(2)}ms`);
      }
    }
  });

  return {
    measureApiCall: <T>(apiCall: () => Promise<T>, endpoint: string) => 
      monitor.measureApiCall(apiCall, endpoint),
    getMetrics: () => monitor.getMetrics()
  };
};

// Export the singleton instance
export const performanceMonitor = PerformanceMonitor.getInstance();