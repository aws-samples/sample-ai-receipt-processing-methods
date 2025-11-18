import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { createLoadingAnimation, respectsReducedMotion } from '../lib/animations';

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl';
  message?: string;
  className?: string;
  variant?: 'spinner' | 'pulse' | 'dots';
}

const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({ 
  size = 'md', 
  message,
  className = '',
  variant = 'spinner'
}) => {
  const sizeClasses = {
    sm: 'w-4 h-4',
    md: 'w-6 h-6',
    lg: 'w-8 h-8',
    xl: 'w-12 h-12',
    '2xl': 'w-16 h-16',
    '3xl': 'w-20 h-20',
    '4xl': 'w-24 h-24'
  };

  const messageSizeClasses = {
    sm: 'text-xs',
    md: 'text-sm',
    lg: 'text-base',
    xl: 'text-lg',
    '2xl': 'text-xl',
    '3xl': 'text-2xl',
    '4xl': 'text-3xl'
  };

  const renderSpinner = () => {
    switch (variant) {
      case 'pulse':
        return (
          <div 
            className={cn(
              'rounded-full bg-primary',
              sizeClasses[size],
              respectsReducedMotion('animate-pulse')
            )}
          />
        );
      
      case 'dots':
        return (
          <div className="flex space-x-1">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={cn(
                  'rounded-full bg-primary',
                  size === 'sm' ? 'w-1 h-1' : 
                  size === 'md' ? 'w-2 h-2' : 
                  size === 'lg' ? 'w-3 h-3' : 
                  size === 'xl' ? 'w-4 h-4' :
                  size === '2xl' ? 'w-5 h-5' : 
                  size === '3xl' ? 'w-6 h-6' : 'w-7 h-7',
                  respectsReducedMotion('animate-bounce')
                )}
                style={{
                  animationDelay: `${i * 0.1}s`,
                  animationDuration: '0.6s'
                }}
              />
            ))}
          </div>
        );
      
      default:
        return (
          <Loader2 
            className={cn(
              'text-primary',
              sizeClasses[size],
              respectsReducedMotion('animate-spin')
            )} 
          />
        );
    }
  };

  return (
    <div className={cn('flex items-center justify-center', className)}>
      <div className={cn(
        'flex flex-col items-center space-y-2',
        respectsReducedMotion('animate-fade-in')
      )}>
        {renderSpinner()}
        {message && (
          <p className={cn(
            'text-muted-foreground text-center',
            messageSizeClasses[size]
          )}>
            {message}
          </p>
        )}
      </div>
    </div>
  );
};

export default LoadingSpinner;