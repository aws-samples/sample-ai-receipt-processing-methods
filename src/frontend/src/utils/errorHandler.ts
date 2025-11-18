import toast from 'react-hot-toast';

export interface ApiError {
  code: string;
  message: string;
  details?: any;
  retryable: boolean;
}

export interface ErrorHandlerOptions {
  showToast?: boolean;
  logError?: boolean;
  retryable?: boolean;
  context?: string;
}

class ErrorHandler {
  private static instance: ErrorHandler;

  static getInstance(): ErrorHandler {
    if (!ErrorHandler.instance) {
      ErrorHandler.instance = new ErrorHandler();
    }
    return ErrorHandler.instance;
  }

  handleError(
    error: any, 
    options: ErrorHandlerOptions = {}
  ): ApiError {
    const {
      showToast = true,
      logError = true,
      context = 'Unknown operation'
    } = options;

    let apiError: ApiError;

    // Handle different error types
    if (error?.response) {
      // HTTP error response
      apiError = this.handleHttpError(error);
    } else if (error?.code) {
      // Network or other coded errors
      apiError = this.handleCodedError(error);
    } else if (error instanceof Error) {
      // Generic JavaScript error
      apiError = this.handleGenericError(error);
    } else {
      // Unknown error format
      apiError = {
        code: 'UNKNOWN_ERROR',
        message: 'An unexpected error occurred',
        details: error,
        retryable: false
      };
    }

    // Log error for debugging
    if (logError) {
      console.error(`[${context}] Error:`, {
        code: apiError.code,
        message: apiError.message,
        details: apiError.details,
        originalError: error
      });
    }

    // Show user-friendly toast notification
    if (showToast) {
      const userMessage = this.getUserFriendlyMessage(apiError);
      toast.error(userMessage, {
        duration: apiError.retryable ? 6000 : 4000,
        id: `error-${apiError.code}` // Prevent duplicate toasts
      });
    }

    return apiError;
  }

  private handleHttpError(error: any): ApiError {
    const status = error.response?.status;
    const data = error.response?.data;
    
    const baseError = {
      details: data,
      retryable: this.isRetryableHttpStatus(status)
    };

    switch (status) {
      case 400:
        return {
          ...baseError,
          code: 'BAD_REQUEST',
          message: data?.message || 'Invalid request. Please check your input.',
          retryable: false
        };
      
      case 401:
        return {
          ...baseError,
          code: 'UNAUTHORIZED',
          message: 'Your session has expired. Please sign in again.',
          retryable: false
        };
      
      case 403:
        return {
          ...baseError,
          code: 'FORBIDDEN',
          message: 'You do not have permission to perform this action.',
          retryable: false
        };
      
      case 404:
        return {
          ...baseError,
          code: 'NOT_FOUND',
          message: 'The requested resource was not found.',
          retryable: false
        };
      
      case 409:
        return {
          ...baseError,
          code: 'CONFLICT',
          message: data?.message || 'A conflict occurred. The resource may have been modified.',
          retryable: false
        };
      
      case 422:
        return {
          ...baseError,
          code: 'VALIDATION_ERROR',
          message: data?.message || 'Please check your input and try again.',
          retryable: false
        };
      
      case 429:
        return {
          ...baseError,
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait a moment and try again.',
          retryable: true
        };
      
      case 500:
        return {
          ...baseError,
          code: 'SERVER_ERROR',
          message: 'A server error occurred. Please try again later.',
          retryable: true
        };
      
      case 502:
      case 503:
      case 504:
        return {
          ...baseError,
          code: 'SERVICE_UNAVAILABLE',
          message: 'The service is temporarily unavailable. Please try again later.',
          retryable: true
        };
      
      default:
        return {
          ...baseError,
          code: `HTTP_${status}`,
          message: data?.message || `Request failed with status ${status}`,
          retryable: status >= 500
        };
    }
  }

  private handleCodedError(error: any): ApiError {
    const retryableCodes = [
      'NETWORK_ERROR',
      'TIMEOUT',
      'CONNECTION_ERROR',
      'ECONNRESET',
      'ENOTFOUND',
      'ECONNREFUSED'
    ];

    return {
      code: error.code,
      message: error.message || 'A network error occurred',
      details: error,
      retryable: retryableCodes.includes(error.code)
    };
  }

  private handleGenericError(error: Error): ApiError {
    return {
      code: 'GENERIC_ERROR',
      message: error.message || 'An unexpected error occurred',
      details: error,
      retryable: false
    };
  }

  private isRetryableHttpStatus(status: number): boolean {
    // 5xx server errors and 429 rate limiting are retryable
    return status >= 500 || status === 429;
  }

  getUserFriendlyMessage(error: ApiError): string {
    switch (error.code) {
      case 'NETWORK_ERROR':
      case 'CONNECTION_ERROR':
        return 'Network connection failed. Please check your internet connection.';
      
      case 'UNAUTHORIZED':
        return 'Your session has expired. Please sign in again.';
      
      case 'FORBIDDEN':
        return 'You do not have permission to perform this action.';
      
      case 'NOT_FOUND':
        return 'The requested item could not be found.';
      
      case 'VALIDATION_ERROR':
        return 'Please check your input and try again.';
      
      case 'RATE_LIMITED':
        return 'Too many requests. Please wait a moment before trying again.';
      
      case 'SERVER_ERROR':
      case 'SERVICE_UNAVAILABLE':
        return 'Service temporarily unavailable. Please try again in a few moments.';
      
      case 'TIMEOUT':
        return 'The request timed out. Please try again.';
      
      default:
        return error.message || 'Something went wrong. Please try again.';
    }
  }

  isRetryable(error: ApiError): boolean {
    return error.retryable;
  }

  shouldShowRetryButton(error: ApiError): boolean {
    return error.retryable && !['RATE_LIMITED'].includes(error.code);
  }

  getRetryDelay(error: ApiError, attemptNumber: number): number {
    const baseDelay = 1000; // 1 second
    const maxDelay = 30000; // 30 seconds

    if (error.code === 'RATE_LIMITED') {
      return Math.min(baseDelay * Math.pow(2, attemptNumber + 2), maxDelay);
    }

    return Math.min(baseDelay * Math.pow(2, attemptNumber), maxDelay);
  }
}

export const errorHandler = ErrorHandler.getInstance();

// Convenience functions
export const handleApiError = (
  error: any, 
  options?: ErrorHandlerOptions
): ApiError => {
  return errorHandler.handleError(error, options);
};

export const isRetryableError = (error: ApiError): boolean => {
  return errorHandler.isRetryable(error);
};

export const getUserFriendlyErrorMessage = (error: ApiError): string => {
  return errorHandler.getUserFriendlyMessage(error);
};