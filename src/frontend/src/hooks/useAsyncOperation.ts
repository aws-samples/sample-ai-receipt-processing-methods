import { useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import { apiUtils } from '../utils/api';

interface UseAsyncOperationOptions {
  onSuccess?: (data?: any) => void;
  onError?: (error: Error) => void;
  successMessage?: string;
  errorMessage?: string;
  showSuccessToast?: boolean;
  showErrorToast?: boolean;
  retryable?: boolean;
  maxRetries?: number;
}

interface AsyncOperationState {
  loading: boolean;
  error: string | null;
  data: any;
  retryCount: number;
}

interface AsyncOperationActions {
  execute: (operation: () => Promise<any>) => Promise<void>;
  retry: () => Promise<void>;
  reset: () => void;
  clearError: () => void;
}

export const useAsyncOperation = (
  options: UseAsyncOperationOptions = {}
): [AsyncOperationState, AsyncOperationActions] => {
  const {
    onSuccess,
    onError,
    successMessage,
    errorMessage,
    showSuccessToast = true,
    showErrorToast = true,
    retryable = true,
    maxRetries = 3
  } = options;

  const [state, setState] = useState<AsyncOperationState>({
    loading: false,
    error: null,
    data: null,
    retryCount: 0
  });

  const [lastOperation, setLastOperation] = useState<(() => Promise<any>) | null>(null);

  const execute = useCallback(async (operation: () => Promise<any>) => {
    try {
      setState(prev => ({ ...prev, loading: true, error: null }));
      setLastOperation(() => operation);

      const result = await operation();
      
      setState(prev => ({ 
        ...prev, 
        loading: false, 
        data: result, 
        retryCount: 0 
      }));

      onSuccess?.(result);
      
      if (showSuccessToast && successMessage) {
        toast.success(successMessage);
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error('An unexpected error occurred');
      const errorMsg = errorMessage || apiUtils.formatErrorMessage(error as any) || error.message;
      
      setState(prev => ({ 
        ...prev, 
        loading: false, 
        error: errorMsg,
        data: null
      }));

      onError?.(error);
      
      if (showErrorToast) {
        toast.error(errorMsg);
      }
    }
  }, [onSuccess, onError, successMessage, errorMessage, showSuccessToast, showErrorToast]);

  const retry = useCallback(async () => {
    if (!lastOperation || state.retryCount >= maxRetries) {
      return;
    }

    try {
      setState(prev => ({ 
        ...prev, 
        loading: true, 
        error: null, 
        retryCount: prev.retryCount + 1 
      }));

      // Add exponential backoff delay
      const delay = 1000 * Math.pow(2, state.retryCount);
      await new Promise(resolve => setTimeout(resolve, delay));

      const result = await lastOperation();
      
      setState(prev => ({ 
        ...prev, 
        loading: false, 
        data: result, 
        error: null 
      }));

      onSuccess?.(result);
      
      if (showSuccessToast && successMessage) {
        toast.success(successMessage);
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error('An unexpected error occurred');
      const errorMsg = errorMessage || apiUtils.formatErrorMessage(error as any) || error.message;
      
      setState(prev => ({ 
        ...prev, 
        loading: false, 
        error: errorMsg 
      }));

      onError?.(error);
      
      if (showErrorToast) {
        toast.error(`Retry failed: ${errorMsg}`);
      }
    }
  }, [lastOperation, state.retryCount, maxRetries, onSuccess, onError, successMessage, errorMessage, showSuccessToast, showErrorToast]);

  const reset = useCallback(() => {
    setState({
      loading: false,
      error: null,
      data: null,
      retryCount: 0
    });
    setLastOperation(null);
  }, []);

  const clearError = useCallback(() => {
    setState(prev => ({ ...prev, error: null }));
  }, []);

  const actions: AsyncOperationActions = {
    execute,
    retry,
    reset,
    clearError
  };

  return [state, actions];
};