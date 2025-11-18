import { useState, useCallback } from 'react';
import { 
  ReceiptUploader, 
  UploadResult, 
  UploadProgress, 
  ReceiptStatus, 
  UploadOptions,
  UploadError,
  ProcessingError 
} from '../utils/s3-upload';

export interface UseReceiptUploadState {
  isUploading: boolean;
  isProcessing: boolean;
  progress: UploadProgress | null;
  status: ReceiptStatus | null;
  error: string | null;
  result: UploadResult | null;
}

export interface UseReceiptUploadActions {
  uploadReceipt: (file: File, options?: Partial<UploadOptions>) => Promise<UploadResult>;
  uploadAndProcess: (file: File, options?: Partial<UploadOptions>) => Promise<UploadResult>;
  pollStatus: (receiptId: string, options?: Partial<UploadOptions>) => Promise<ReceiptStatus>;
  reset: () => void;
}

export interface UseReceiptUploadReturn extends UseReceiptUploadState, UseReceiptUploadActions {}

/**
 * React hook for receipt upload functionality
 * Provides interface for uploading receipts with progress tracking and error handling
 */
export const useReceiptUpload = (): UseReceiptUploadReturn => {
  const [state, setState] = useState<UseReceiptUploadState>({
    isUploading: false,
    isProcessing: false,
    progress: null,
    status: null,
    error: null,
    result: null,
  });

  const reset = useCallback(() => {
    setState({
      isUploading: false,
      isProcessing: false,
      progress: null,
      status: null,
      error: null,
      result: null,
    });
  }, []);

  const updateProgress = useCallback((progress: UploadProgress) => {
    setState(prev => ({
      ...prev,
      progress,
      isUploading: progress.stage === 'uploading' || progress.stage === 'preparing',
      isProcessing: progress.stage === 'processing',
    }));
  }, []);

  const updateStatus = useCallback((status: ReceiptStatus) => {
    setState(prev => ({
      ...prev,
      status,
      isProcessing: status.status === 'processing',
    }));
  }, []);

  const handleError = useCallback((error: Error) => {
    let errorMessage = 'An unexpected error occurred';
    
    if (error instanceof UploadError) {
      switch (error.code) {
        case 'NO_FILE':
          errorMessage = 'Please select a file to upload';
          break;
        case 'INVALID_FILE_TYPE':
          errorMessage = 'Please select a valid image or PDF file';
          break;
        case 'FILE_TOO_LARGE':
          errorMessage = 'File is too large. Maximum size is 10MB';
          break;
        case 'FILE_TOO_SMALL':
          errorMessage = 'File is too small. Minimum size is 1KB';
          break;
        case 'AUTH_FAILED':
          errorMessage = 'Authentication failed. Please sign in again';
          break;
        case 'NETWORK_ERROR':
          errorMessage = 'Network error. Please check your connection and try again';
          break;
        default:
          errorMessage = error.message;
      }
    } else if (error instanceof ProcessingError) {
      switch (error.code) {
        case 'PROCESSING_TIMEOUT':
          errorMessage = 'Processing is taking longer than expected. Please check back later';
          break;
        case 'PROCESSING_FAILED':
          errorMessage = 'Failed to process receipt. Please try uploading again';
          break;
        default:
          errorMessage = error.message;
      }
    } else {
      errorMessage = error.message || errorMessage;
    }

    setState(prev => ({
      ...prev,
      error: errorMessage,
      isUploading: false,
      isProcessing: false,
    }));
  }, []);

  const uploadReceipt = useCallback(async (
    file: File, 
    options: Partial<UploadOptions> = {}
  ): Promise<UploadResult> => {
    try {
      reset();
      setState(prev => ({ ...prev, isUploading: true }));

      const result = await ReceiptUploader.uploadReceipt(file, {
        ...options,
        onProgress: (progress) => {
          updateProgress(progress);
          options.onProgress?.(progress);
        },
        onStatusUpdate: (status) => {
          updateStatus(status);
          options.onStatusUpdate?.(status);
        },
      });

      setState(prev => ({
        ...prev,
        result,
        isUploading: false,
        progress: {
          loaded: file.size,
          total: file.size,
          percentage: 100,
          stage: 'completed',
        },
      }));

      return result;
    } catch (error) {
      handleError(error as Error);
      throw error;
    }
  }, [reset, updateProgress, updateStatus, handleError]);

  const uploadAndProcess = useCallback(async (
    file: File, 
    options: Partial<UploadOptions> = {}
  ): Promise<UploadResult> => {
    try {
      reset();
      setState(prev => ({ ...prev, isUploading: true }));

      const result = await ReceiptUploader.uploadAndProcess(file, {
        ...options,
        onProgress: (progress) => {
          updateProgress(progress);
          options.onProgress?.(progress);
        },
        onStatusUpdate: (status) => {
          updateStatus(status);
          options.onStatusUpdate?.(status);
        },
      });

      setState(prev => ({
        ...prev,
        result,
        isUploading: false,
        isProcessing: false,
        progress: {
          loaded: file.size,
          total: file.size,
          percentage: 100,
          stage: 'completed',
        },
      }));

      return result;
    } catch (error) {
      handleError(error as Error);
      throw error;
    }
  }, [reset, updateProgress, updateStatus, handleError]);

  const pollStatus = useCallback(async (
    receiptId: string, 
    options: Partial<UploadOptions> = {}
  ): Promise<ReceiptStatus> => {
    try {
      setState(prev => ({ ...prev, isProcessing: true, error: null }));

      const status = await ReceiptUploader.pollProcessingStatus(receiptId, {
        ...options,
        onStatusUpdate: (status) => {
          updateStatus(status);
          options.onStatusUpdate?.(status);
        },
      });

      setState(prev => ({ ...prev, isProcessing: false }));
      return status;
    } catch (error) {
      handleError(error as Error);
      throw error;
    }
  }, [updateStatus, handleError]);

  return {
    ...state,
    uploadReceipt,
    uploadAndProcess,
    pollStatus,
    reset,
  };
};