import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { animationPresets, respectsReducedMotion, microAnimations } from '../lib/animations';

interface LoadingButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  loadingText?: string;
  icon?: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'ghost';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}

const LoadingButton: React.FC<LoadingButtonProps> = ({
  loading = false,
  loadingText,
  icon,
  variant = 'primary',
  size = 'md',
  children,
  disabled,
  className = '',
  ...props
}) => {
  const baseClasses = cn(
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg',
    'focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary',
    'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
    'touch-target transition-all duration-200',
    animationPresets.button
  );
  
  const variantClasses = {
    primary: 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm hover:shadow-md',
    secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-border',
    success: 'bg-green-600 text-white hover:bg-green-700 shadow-sm hover:shadow-md',
    warning: 'bg-yellow-500 text-white hover:bg-yellow-600 shadow-sm hover:shadow-md',
    error: 'bg-red-600 text-white hover:bg-red-700 shadow-sm hover:shadow-md',
    ghost: 'bg-transparent hover:bg-accent hover:text-accent-foreground'
  };
  
  const sizeClasses = {
    xs: 'px-2 py-1 text-xs min-h-[32px]',
    sm: 'px-3 py-2 text-sm min-h-[36px]',
    md: 'px-4 py-2 text-sm min-h-[40px]',
    lg: 'px-6 py-3 text-base min-h-[44px]',
    xl: 'px-8 py-4 text-lg min-h-[48px]'
  };

  const spinnerSizes = {
    xs: 12,
    sm: 14,
    md: 16,
    lg: 18,
    xl: 20
  };

  const isDisabled = disabled || loading;

  return (
    <button
      {...props}
      disabled={isDisabled}
      className={cn(
        baseClasses,
        variantClasses[variant],
        sizeClasses[size],
        loading && 'cursor-wait',
        className
      )}
    >
      {loading ? (
        <>
          <Loader2 
            size={spinnerSizes[size]} 
            className={respectsReducedMotion('animate-spin')}
          />
          <span className={respectsReducedMotion('animate-pulse')}>
            {loadingText || 'Loading...'}
          </span>
        </>
      ) : (
        <>
          {icon && (
            <span className={cn(
              'flex-shrink-0 transition-transform duration-200',
              respectsReducedMotion('group-hover:scale-110')
            )}>
              {icon}
            </span>
          )}
          <span>{children}</span>
        </>
      )}
    </button>
  );
};

export default LoadingButton;