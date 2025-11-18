import React from 'react';
import { AlertCircle, RefreshCw, X } from 'lucide-react';

interface ErrorMessageProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
  retryLabel?: string;
  variant?: 'inline' | 'card' | 'banner';
  className?: string;
}

const ErrorMessage: React.FC<ErrorMessageProps> = ({
  title = 'Something went wrong',
  message,
  onRetry,
  onDismiss,
  retryLabel = 'Try again',
  variant = 'card',
  className = ''
}) => {
  const baseClasses = 'flex items-start space-x-3';
  
  const variantClasses = {
    inline: 'p-3 bg-error-50 border border-error-200 rounded-lg',
    card: 'p-4 bg-error-50 border border-error-200 rounded-xl shadow-sm',
    banner: 'p-4 bg-error-500 text-white'
  };

  const iconColor = variant === 'banner' ? 'text-white' : 'text-error-500';
  const titleColor = variant === 'banner' ? 'text-white' : 'text-error-800';
  const messageColor = variant === 'banner' ? 'text-error-100' : 'text-error-600';

  return (
    <div className={`${baseClasses} ${variantClasses[variant]} ${className}`}>
      <AlertCircle size={20} className={`${iconColor} flex-shrink-0 mt-0.5`} />
      
      <div className="flex-1 min-w-0">
        <h4 className={`font-medium ${titleColor}`}>{title}</h4>
        <p className={`text-sm mt-1 ${messageColor}`}>{message}</p>
        
        {(onRetry || onDismiss) && (
          <div className="flex items-center space-x-3 mt-3">
            {onRetry && (
              <button
                onClick={onRetry}
                className={`inline-flex items-center space-x-1 text-sm font-medium ${
                  variant === 'banner' 
                    ? 'text-white hover:text-error-100' 
                    : 'text-error-700 hover:text-error-800'
                } transition-colors`}
              >
                <RefreshCw size={14} />
                <span>{retryLabel}</span>
              </button>
            )}
            
            {onDismiss && (
              <button
                onClick={onDismiss}
                className={`inline-flex items-center space-x-1 text-sm font-medium ${
                  variant === 'banner' 
                    ? 'text-white hover:text-error-100' 
                    : 'text-error-700 hover:text-error-800'
                } transition-colors`}
              >
                <X size={14} />
                <span>Dismiss</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ErrorMessage;