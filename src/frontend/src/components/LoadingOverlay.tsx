import React from 'react';
import { createPortal } from 'react-dom';
import LoadingSpinner from './LoadingSpinner';
import { cn } from '../lib/utils';
import { respectsReducedMotion, microAnimations, themeTransitions } from '../lib/animations';

interface LoadingOverlayProps {
  isVisible: boolean;
  message?: string;
  progress?: number;
  onCancel?: () => void;
  cancelLabel?: string;
  backdrop?: boolean;
  variant?: 'default' | 'minimal' | 'blur' | 'receipt';
  showTimer?: boolean;
  startTime?: number;
}

const LoadingOverlay: React.FC<LoadingOverlayProps> = ({
  isVisible,
  message = 'Loading...',
  progress,
  onCancel,
  cancelLabel = 'Cancel',
  backdrop = true,
  variant = 'default',
  showTimer = false,
  startTime
}) => {
  const [elapsedTime, setElapsedTime] = React.useState(0);

  // Timer effect
  React.useEffect(() => {
    if (!isVisible || !showTimer || !startTime) {
      setElapsedTime(0);
      return;
    }

    const interval = setInterval(() => {
      const now = Date.now();
      const elapsed = Math.round(((now - startTime) / 1000) * 10) / 10; // Round to 1 decimal place
      setElapsedTime(elapsed);
    }, 100); // Update every 100ms for smoother display

    return () => clearInterval(interval);
  }, [isVisible, showTimer, startTime]);

  // Format elapsed time
  const formatTime = (seconds: number): string => {
    if (seconds < 60) {
      return `${seconds}s`;
    } else {
      const minutes = Math.floor(seconds / 60);
      const remainingSeconds = Math.round((seconds % 60) * 10) / 10; // Keep 1 decimal place
      return `${minutes}m ${remainingSeconds}s`;
    }
  };

  if (!isVisible) return null;

  const backdropVariants = {
    default: 'bg-black/50 backdrop-blur-sm',
    minimal: 'bg-background/80',
    blur: 'bg-background/90 backdrop-blur-md',
    receipt: 'bg-black/75 backdrop-blur-lg'
  };

  const overlay = (
    <div 
      className={cn(
        'fixed inset-0 z-[9999] flex items-center justify-center',
        'transition-all duration-300 ease-out',
        respectsReducedMotion('animate-fade-in')
      )}
      style={{ 
        pointerEvents: 'all',
        touchAction: 'none'
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {backdrop && (
        <div 
          className={cn(
            'absolute inset-0 transition-all duration-300 ease-out',
            backdropVariants[variant]
          )}
          style={{ pointerEvents: 'all' }}
        />
      )}
      
      <div className={cn(
        'relative rounded-2xl shadow-xl border w-full mx-4',
        'transition-all duration-300 ease-out',
        themeTransitions.smooth,
        respectsReducedMotion('animate-scale-in'),
        variant === 'receipt' 
          ? 'bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-950 dark:to-indigo-950 p-8 max-w-md' 
          : 'bg-card p-8 max-w-sm'
      )}
      style={{ pointerEvents: 'all' }}>
        <div className="text-center">
          {variant === 'receipt' ? (
            <div className="mb-6">
              {/* Compact spinner */}
              <div className={cn(
                'flex justify-center mb-4',
                respectsReducedMotion('animate-spin')
              )}>
                <LoadingSpinner size="lg" variant="spinner" />
              </div>
            </div>
          ) : (
            <div className={respectsReducedMotion('animate-float')}>
              <LoadingSpinner size="lg" variant="spinner" />
            </div>
          )}
          
          <h3 className={cn(
            'font-bold text-foreground mb-3',
            variant === 'receipt' ? 'text-xl' : 'text-lg mt-4',
            respectsReducedMotion('animate-slide-up')
          )}>
            {message}
          </h3>
          
          {variant === 'receipt' && (
            <>
              {/* Timer display */}
              {showTimer && startTime && (
                <div className={cn(
                  'text-sm text-blue-600 dark:text-blue-400 font-mono mb-4',
                  respectsReducedMotion('animate-pulse')
                )}>
                  {formatTime(elapsedTime)}
                </div>
              )}
              
              {/* Processing steps indicator - compact */}
              <div className={cn(
                'flex justify-center space-x-3 mb-6',
                respectsReducedMotion('animate-slide-up')
              )}>
                {['OCR', 'Extract', 'Validate'].map((step, index) => (
                  <div
                    key={step}
                    className={cn(
                      'px-4 py-2 rounded-full text-sm font-medium transition-all duration-500',
                      'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800',
                      respectsReducedMotion('animate-pulse')
                    )}
                    style={{
                      animationDelay: `${index * 0.5}s`,
                      animationDuration: '2s'
                    }}
                  >
                    {step}
                  </div>
                ))}
              </div>
            </>
          )}
          
          {progress !== undefined && (
            <div className={cn(
              'mt-4',
              respectsReducedMotion('animate-slide-up')
            )}>
              <div className="flex justify-between text-sm text-muted-foreground mb-2">
                <span>Progress</span>
                <span className={respectsReducedMotion('animate-pulse')}>
                  {Math.round(progress)}%
                </span>
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <div 
                  className={cn(
                    'h-full bg-primary rounded-full transition-all duration-500 ease-out',
                    respectsReducedMotion('animate-shimmer')
                  )}
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}
          
          {onCancel && (
            <button
              onClick={onCancel}
              className={cn(
                'inline-flex items-center justify-center rounded-lg font-medium',
                'bg-secondary text-secondary-foreground hover:bg-secondary/80',
                'focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
                'transition-all duration-200 ease-out border border-gray-200 dark:border-gray-700',
                variant === 'receipt' ? 'px-6 py-2.5 text-sm mt-4' : 'px-4 py-2 text-sm mt-6',
                respectsReducedMotion('hover:scale-105 active:scale-95'),
                respectsReducedMotion('animate-slide-up')
              )}
            >
              {cancelLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
};

export default LoadingOverlay;