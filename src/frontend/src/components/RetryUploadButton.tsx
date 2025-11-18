import React, { useState } from 'react';
import { Button } from './ui/button';
import { RefreshCw, AlertCircle, CheckCircle } from 'lucide-react';
import { useReceiptUpload } from '../hooks/useReceiptUpload';
import { UploadError, ProcessingError } from '../utils/s3-upload';
import toast from 'react-hot-toast';

interface RetryUploadButtonProps {
  file: File;
  onSuccess?: (receiptId: string, extractedData?: any) => void;
  onError?: (error: Error) => void;
  className?: string;
  variant?: 'default' | 'outline' | 'ghost';
  size?: 'sm' | 'default' | 'lg';
  showProgress?: boolean;
}

/**
 * Retry Upload Button Component
 * 
 * Provides a button that allows users to retry failed receipt uploads
 * with automatic retry logic and user feedback.
 */
export const RetryUploadButton: React.FC<RetryUploadButtonProps> = ({
  file,
  onSuccess,
  onError,
  className = '',
  variant = 'outline',
  size = 'default',
  showProgress = true
}) => {
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);
  
  const {
    uploadAndProcess,
    isUploading,
    isProcessing,
    progress,
    error,
    reset
  } = useReceiptUpload();

  const handleRetry = async () => {
    try {
      reset();
      setRetryAttempt(prev => prev + 1);
      setLastError(null);

      const result = await uploadAndProcess(file, {
        maxRetries: 3,
        retryDelay: 1000 * Math.pow(2, retryAttempt), // Exponential backoff
        onProgress: (progress) => {
          if (showProgress) {
            console.log(`Upload progress: ${progress.percentage}%`);
          }
        },
        onStatusUpdate: (status) => {
          console.log(`Status update: ${status.status}`);
        }
      });

      if (result.status === 'processed') {
        toast.success('Receipt uploaded and processed successfully!');
        onSuccess?.(result.receiptId, result.extractedData);
      } else if (result.status === 'uploaded') {
        toast.success('Receipt uploaded successfully! Processing in progress...');
        onSuccess?.(result.receiptId);
      }

    } catch (error) {
      console.error('Retry failed:', error);
      
      let errorMessage = 'Upload failed. Please try again.';
      
      if (error instanceof UploadError) {
        switch (error.code) {
          case 'INVALID_FILE_TYPE':
            errorMessage = 'Please select a valid image or PDF file';
            break;
          case 'FILE_TOO_LARGE':
            errorMessage = 'File is too large. Maximum size is 10MB';
            break;
          case 'AUTH_FAILED':
            errorMessage = 'Authentication failed. Please sign in again';
            break;
          case 'NETWORK_ERROR':
            errorMessage = 'Network error. Please check your connection';
            break;
          default:
            errorMessage = error.message;
        }
      } else if (error instanceof ProcessingError) {
        errorMessage = 'Processing failed. The file may be corrupted or unreadable';
      }

      setLastError(errorMessage);
      toast.error(errorMessage);
      onError?.(error as Error);
    }
  };

  const getButtonText = () => {
    if (isUploading) {
      return showProgress && progress 
        ? `Uploading ${progress.percentage}%` 
        : 'Uploading...';
    }
    
    if (isProcessing) {
      return 'Processing...';
    }
    
    if (retryAttempt === 0) {
      return 'Retry Upload';
    }
    
    return `Retry (${retryAttempt})`;
  };

  const getButtonIcon = () => {
    if (isUploading || isProcessing) {
      return <RefreshCw className="w-4 h-4 animate-spin" />;
    }
    
    if (lastError) {
      return <AlertCircle className="w-4 h-4" />;
    }
    
    return <RefreshCw className="w-4 h-4" />;
  };

  const isDisabled = isUploading || isProcessing;

  return (
    <div className="flex flex-col gap-2">
      <Button
        onClick={handleRetry}
        disabled={isDisabled}
        variant={variant}
        size={size}
        className={`${className} ${lastError ? 'border-red-300 text-red-700' : ''}`}
      >
        {getButtonIcon()}
        <span className="ml-2">{getButtonText()}</span>
      </Button>
      
      {showProgress && progress && (isUploading || isProcessing) && (
        <div className="w-full bg-gray-200 rounded-full h-2">
          <div 
            className="bg-blue-600 h-2 rounded-full transition-all duration-300"
            style={{ width: `${progress.percentage}%` }}
          />
        </div>
      )}
      
      {lastError && (
        <div className="text-sm text-red-600 bg-red-50 p-2 rounded border border-red-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{lastError}</span>
          </div>
        </div>
      )}
      
      {retryAttempt > 0 && !lastError && !isUploading && !isProcessing && (
        <div className="text-sm text-green-600 bg-green-50 p-2 rounded border border-green-200">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 flex-shrink-0" />
            <span>Upload successful after {retryAttempt} attempt{retryAttempt > 1 ? 's' : ''}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default RetryUploadButton;