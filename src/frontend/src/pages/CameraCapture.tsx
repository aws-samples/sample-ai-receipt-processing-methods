import React, { useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, FileImage, AlertCircle, Camera, ArrowLeft, Scan, CheckCircle, Clock, Loader2 } from 'lucide-react';
import CameraComponent from '../components/Camera/CameraComponent';
import { useAuth } from '../contexts/AuthContext';
import { ReceiptUploader, UploadProgress, ReceiptStatus, UploadError, ProcessingError } from '../utils/s3-upload';
import toast from 'react-hot-toast';
import { ActionCard } from '../components/ui/action-card';
import { FAB } from '../components/ui/fab';
import { ResponsiveContainer } from '../components/ui';
import { useMobileViewport, useHapticFeedback } from '../hooks/useMobileInteractions';
import { ReceiptImagePreview } from '../components/ReceiptImageViewer';
import { RetryUploadButton } from '../components/RetryUploadButton';
import { logger } from '../utils/logger';
import { convertPdfToImage, isPdfFile, isImageFile, getFileTypeDescription } from '../utils/pdf-converter';
import { getOcrMethodDisplayName } from '../utils/ocrMethodLabels';

// API function to store OCR preferences
const storeOcrPreferences = async (receiptId: string, ocrMethod: string, llmModel: string) => {
  const awsConfig = (window as any).AWS_CONFIG;
  if (!awsConfig?.apiUrl) {
    throw new Error('AWS_CONFIG.apiUrl is not configured');
  }
  
  const response = await fetch(`${awsConfig.apiUrl}/receipts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${user?.accessToken}`,
    },
    body: JSON.stringify({
      action: 'updatePreferences',
      receiptId,
      ocrMethod,
      llmModel: ocrMethod === 'llm' ? llmModel : undefined
    }),
  });

  if (!response.ok) {
    throw new Error(`Failed to store OCR preferences: ${response.statusText}`);
  }

  return response.json();
};

type CaptureMode = 'selection' | 'camera' | 'upload' | 'preview';

interface ProcessingState {
  receiptId?: string;
  stage: 'idle' | 'uploading' | 'processing' | 'completed' | 'failed';
  progress: number;
  message: string;
  error?: string;
  extractedData?: any;
}

const CameraCapture: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isMobile } = useMobileViewport();
  const { lightTap, success, error } = useHapticFeedback();
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [mode, setMode] = useState<CaptureMode>('selection');
  const [ocrMethod, setOcrMethod] = useState<'textract-expense' | 'textract-document' | 'bedrock-data-automation' | 'llm'>('textract-expense');
  const [llmModel, setLlmModel] = useState<string>('anthropic.claude-3-haiku-20240307-v1:0');
  const [processingState, setProcessingState] = useState<ProcessingState>({
    stage: 'idle',
    progress: 0,
    message: '',
  });

  const handleCapture = useCallback(async (imageData: string) => {
    logger.info('USER', 'Receipt captured via camera', {
      imageSize: `${imageData.length} characters`,
      timestamp: new Date().toISOString()
    });
    
    // Convert data URL to File object for the new upload flow
    try {
      const response = await fetch(imageData);
      const blob = await response.blob();
      const mimeType = imageData.split(',')[0].split(':')[1].split(';')[0];
      const fileExtension = mimeType === 'application/pdf' ? 'pdf' : 'jpg';
      const fileName = `receipt-${Date.now()}.${fileExtension}`;
      const file = new File([blob], fileName, { type: mimeType });
      
      setCapturedImage(imageData);
      setCapturedFile(file);
      setMode('preview');
    } catch (error) {
      console.error('Failed to convert captured image to file:', error);
      toast.error('Failed to process captured image');
    }
  }, []);

  const handleRetake = useCallback(() => {
    setCapturedImage(null);
    setCapturedFile(null);
    setProcessingState({
      stage: 'idle',
      progress: 0,
      message: '',
    });
    setMode('selection');
  }, []);

  const handleCameraMode = useCallback(() => {
    if (isMobile) lightTap();
    setMode('camera');
  }, [isMobile, lightTap]);

  const handleUploadMode = useCallback(() => {
    if (isMobile) lightTap();
    setMode('upload');
  }, [isMobile, lightTap]);

  const handleBackToSelection = useCallback(() => {
    setMode('selection');
    setCapturedImage(null);
  }, []);

  const handleFileUpload = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // File validation
    const validationResult = validateFile(file);
    if (!validationResult.isValid) {
      toast.error(validationResult.error);
      return;
    }

    try {
      let fileToProcess = file;
      let fileName = file.name;

      // Convert PDF to image if needed
      if (isPdfFile(file)) {
        // PDF detected, converting to image
        toast.loading('Converting PDF to image...', { id: 'pdf-conversion' });
        
        const conversionResult = await convertPdfToImage(file);
        
        if (!conversionResult.success) {
          toast.error(`PDF conversion failed: ${conversionResult.error}`, { id: 'pdf-conversion' });
          return;
        }

        // Create new File object from converted image blob
        fileToProcess = new File(
          [conversionResult.imageBlob!], 
          conversionResult.convertedFileName!, 
          { type: 'image/jpeg' }
        );
        fileName = conversionResult.convertedFileName!;
        
        toast.success('PDF converted to image successfully!', { id: 'pdf-conversion' });
        // PDF converted successfully
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        setCapturedImage(result);
        setCapturedFile(fileToProcess);
        setMode('preview');
      };
      reader.readAsDataURL(fileToProcess);
      
    } catch (error) {
      console.error('❌ File processing error:', error);
      toast.error('Failed to process file. Please try again.');
    }
    
    // Reset the input value to allow selecting the same file again
    event.target.value = '';
  }, []);

  // File validation function
  const validateFile = (file: File): { isValid: boolean; error: string } => {
    // Check file type
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
    if (!allowedTypes.includes(file.type)) {
      return {
        isValid: false,
        error: 'Please select a valid image (JPG, PNG) or PDF file.'
      };
    }

    // Check file size (10MB limit)
    const maxSize = 10 * 1024 * 1024; // 10MB in bytes
    if (file.size > maxSize) {
      return {
        isValid: false,
        error: 'File size must be less than 10MB.'
      };
    }

    // Minimum file size check (1KB)
    const minSize = 1024; // 1KB
    if (file.size < minSize) {
      return {
        isValid: false,
        error: 'File is too small. Please select a valid receipt image or PDF.'
      };
    }

    return { isValid: true, error: '' };
  };

  const processReceipt = useCallback(async () => {
    if (!capturedFile || !capturedImage) return;

    // Processing receipt upload

    // Reset processing state
    setProcessingState({
      stage: 'uploading',
      progress: 0,
      message: 'Preparing upload...',
    });

    try {
      // Upload to S3 with progress tracking
      const uploadResult = await ReceiptUploader.uploadReceipt(capturedFile, {
          onProgress: (progress: UploadProgress) => {
            // Upload progress tracking
            
            let message = '';
            switch (progress.stage) {
              case 'preparing':
                message = 'Preparing upload...';
                break;
              case 'uploading':
                message = `Uploading... ${progress.percentage}%`;
                break;
              case 'processing':
                message = 'Processing receipt...';
                break;
              case 'completed':
                message = 'Upload complete!';
                break;
              case 'failed':
                message = 'Upload failed';
                break;
            }
            
            setProcessingState({
              stage: progress.stage === 'processing' ? 'processing' : 'uploading',
              progress: progress.percentage,
              message,
            });
          },
          maxRetries: 3,
          retryDelay: 1000,
          ocrMethod,
          llmModel,
        });

      // Upload completed successfully
      if (isMobile) success();
      
      setProcessingState({
        stage: 'completed',
        progress: 100,
        message: 'Uploading complete! Processing in background...',
        receiptId: uploadResult.receiptId,
      });

      // Navigate after a brief delay to show success state
      setTimeout(() => {
        navigate('/expenses/new', {
          state: {
            receiptId: uploadResult.receiptId,
            imageData: capturedImage,
            backgroundProcessing: true,
            ocrMethod,
            llmModel
          }
        });
      }, 1500);
      
      // Receipt processing flow completed
      
    } catch (err) {
      console.error('❌ Failed to process receipt:', err);
      // Processing failed
      
      if (isMobile) error();
      
      let errorMessage = 'Failed to process receipt. Please try again.';
      let retryable = true;
      
      if (err instanceof UploadError) {
        errorMessage = err.message;
        retryable = err.retryable;
        
        // Specific error handling
        switch (err.code) {
          case 'AUTH_FAILED':
            errorMessage = 'Authentication failed. Please sign in again.';
            retryable = false;
            break;
          case 'FILE_TOO_LARGE':
          case 'FILE_TOO_SMALL':
          case 'INVALID_FILE_TYPE':
            retryable = false;
            break;
          case 'NETWORK_ERROR':
            errorMessage = 'Network error. Please check your connection and try again.';
            break;
        }
      }
      
      setProcessingState({
        stage: 'failed',
        progress: 0,
        message: retryable ? 'Upload failed - you can retry' : 'Upload failed',
        error: errorMessage,
      });
      
      toast.error(errorMessage);
    }
  }, [capturedFile, capturedImage, navigate, isMobile, success, error, ocrMethod, llmModel]);

  // Retry function for failed uploads - using a simple function instead of useCallback
  const retryUpload = () => {
    setProcessingState({
      stage: 'idle',
      progress: 0,
      message: '',
    });
    processReceipt();
  };

  // Selection Mode - Show both capture and upload options immediately
  if (mode === 'selection') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-blue-900 p-4 pb-20 md:pb-4">
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Header Card */}
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6">
            <button
              onClick={() => navigate(-1)}
              className="flex items-center space-x-2 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors duration-200 mb-4"
            >
              <ArrowLeft size={20} />
              <span>Back</span>
            </button>
            
            <div className="text-center">
              <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/50 rounded-full flex items-center justify-center mx-auto mb-4">
                <Scan size={32} className="text-blue-600 dark:text-blue-400" />
              </div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Add Receipt</h1>
              <p className="text-gray-600 dark:text-gray-300">Choose how you'd like to add your receipt</p>
            </div>
          </div>

          {/* OCR Processing Method Selection - Compact Mobile-Friendly */}
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-xl shadow-lg border border-white/20 dark:border-gray-700/20 p-4 max-w-2xl mx-auto">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3 flex items-center">
              <div className="w-6 h-6 bg-blue-100 dark:bg-blue-900/50 rounded-lg flex items-center justify-center mr-2">
                <Scan size={14} className="text-blue-600 dark:text-blue-400" />
              </div>
              Processing Method
            </h3>
            
            <div className="space-y-2">
              <label className="flex items-center p-3 rounded-lg border border-gray-200 dark:border-gray-600 hover:border-blue-300 dark:hover:border-blue-500 cursor-pointer transition-colors">
                <input
                  type="radio"
                  name="ocrMethod"
                  value="textract-expense"
                  checked={ocrMethod === 'textract-expense'}
                  onChange={(e) => setOcrMethod(e.target.value as any)}
                  className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500 focus:ring-2"
                />
                <div className="ml-3 flex-1">
                  <span className="text-sm font-medium text-gray-900 dark:text-white">Textract - Expense Analysis</span>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Specialized for receipts and invoices</p>
                </div>
              </label>

              <label className="flex items-center p-3 rounded-lg border border-gray-200 dark:border-gray-600 hover:border-blue-300 dark:hover:border-blue-500 cursor-pointer transition-colors">
                <input
                  type="radio"
                  name="ocrMethod"
                  value="textract-document"
                  checked={ocrMethod === 'textract-document'}
                  onChange={(e) => setOcrMethod(e.target.value as any)}
                  className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500 focus:ring-2"
                />
                <div className="ml-3 flex-1">
                  <span className="text-sm font-medium text-gray-900 dark:text-white">Textract - Document Analysis</span>
                  <p className="text-xs text-gray-500 dark:text-gray-400">General document analysis</p>
                </div>
              </label>

              <label className="flex items-center p-3 rounded-lg border border-gray-200 dark:border-gray-600 hover:border-blue-300 dark:hover:border-blue-500 cursor-pointer transition-colors">
                <input
                  type="radio"
                  name="ocrMethod"
                  value="bedrock-data-automation"
                  checked={ocrMethod === 'bedrock-data-automation'}
                  onChange={(e) => setOcrMethod(e.target.value as any)}
                  className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500 focus:ring-2"
                />
                <div className="ml-3 flex-1">
                  <span className="text-sm font-medium text-gray-900 dark:text-white">Bedrock Data Automation</span>
                  <p className="text-xs text-gray-500 dark:text-gray-400">AI-powered document processing</p>
                </div>
              </label>

              <label className="flex flex-col p-3 rounded-lg border border-gray-200 dark:border-gray-600 hover:border-blue-300 dark:hover:border-blue-500 cursor-pointer transition-colors">
                <div className="flex items-center">
                  <input
                    type="radio"
                    name="ocrMethod"
                    value="llm"
                    checked={ocrMethod === 'llm'}
                    onChange={(e) => setOcrMethod(e.target.value as any)}
                    className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500 focus:ring-2"
                  />
                  <div className="ml-3 flex-1">
                    <span className="text-sm font-medium text-gray-900 dark:text-white">Vision Language Model</span>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Advanced AI for document understanding</p>
                  </div>
                </div>
                
                {ocrMethod === 'llm' && (
                  <div className="mt-3 ml-7">
                    <select
                      value={llmModel}
                      onChange={(e) => setLlmModel(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <optgroup label="Anthropic (Best Performance)">
                        <option value="anthropic.claude-opus-4-1-20250805-v1:0">Claude Opus 4.1</option>
                        <option value="anthropic.claude-3-7-sonnet-20250219-v1:0">Claude 3.7 Sonnet</option>
                        <option value="anthropic.claude-3-5-sonnet-20241022-v2:0">Claude 3.5 Sonnet v2</option>
                        <option value="anthropic.claude-3-haiku-20240307-v1:0">Claude 3 Haiku</option>
                      </optgroup>
                      <optgroup label="Amazon (AWS Native)">
                        <option value="amazon.nova-premier-v1:0">Nova Premier</option>
                        <option value="amazon.nova-pro-v1:0">Nova Pro</option>
                        <option value="amazon.nova-lite-v1:0">Nova Lite</option>
                      </optgroup>
                    </select>
                  </div>
                )}
              </label>
            </div>
          </div>

          {/* Action Cards */}
          <div className="grid gap-4 max-w-2xl mx-auto">
            <div 
              onClick={handleCameraMode}
              className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-8 hover:shadow-xl hover:scale-[1.02] transition-all duration-200 cursor-pointer group"
            >
              <div className="flex items-center space-x-4">
                <div className="w-16 h-16 bg-blue-600 rounded-2xl flex items-center justify-center group-hover:bg-blue-700 transition-colors duration-200">
                  <Camera size={32} className="text-white" />
                </div>
                <div className="flex-1">
                  <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">Capture Photo</h3>
                  <p className="text-gray-600 dark:text-gray-300">Take a photo of your receipt using camera</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Best for physical receipts - ensure good lighting</p>
                </div>
              </div>
            </div>
            
            <div 
              onClick={handleUploadMode}
              className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-8 hover:shadow-xl hover:scale-[1.02] transition-all duration-200 cursor-pointer group"
            >
              <div className="flex items-center space-x-4">
                <div className="w-16 h-16 bg-green-600 rounded-2xl flex items-center justify-center group-hover:bg-green-700 transition-colors duration-200">
                  <FileImage size={32} className="text-white" />
                </div>
                <div className="flex-1">
                  <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">Upload File</h3>
                  <p className="text-gray-600 dark:text-gray-300">Select image or PDF from your device</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Perfect for digital receipts and screenshots</p>
                </div>
              </div>
            </div>
          </div>


        </div>
      </div>
    );
  }

  // Camera Mode - Show camera interface
  if (mode === 'camera') {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
        <CameraComponent
          onCapture={handleCapture}
          onClose={handleBackToSelection}
        />
      </div>
    );
  }

  // Upload Mode - Show file picker interface
  if (mode === 'upload') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-blue-900 p-4 pb-20 md:pb-4">
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Header Card */}
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6">
            <button
              onClick={handleBackToSelection}
              className="flex items-center space-x-2 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors duration-200 mb-4"
            >
              <ArrowLeft size={20} />
              <span>Back</span>
            </button>
            
            <div className="text-center">
              <div className="w-16 h-16 bg-green-100 dark:bg-green-900/50 rounded-full flex items-center justify-center mx-auto mb-4">
                <FileImage size={32} className="text-green-600 dark:text-green-400" />
              </div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Select Receipt File</h1>
              <p className="text-gray-600 dark:text-gray-300">Choose an image or PDF file from your device<br />
                <span className="text-sm text-blue-600 dark:text-blue-400">PDFs will be automatically converted to images</span>
              </p>
            </div>
          </div>

          {/* File Upload Area */}
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-8">
            <label className="block cursor-pointer">
              <input
                type="file"
                accept="image/jpeg,image/jpg,image/png,application/pdf"
                onChange={handleFileUpload}
                className="sr-only"
              />
              <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-2xl p-12 text-center hover:border-blue-500 dark:hover:border-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all duration-200 group">
                <div className="flex flex-col items-center space-y-4">
                  <div className="w-20 h-20 bg-blue-100 dark:bg-blue-900/50 group-hover:bg-blue-200 dark:group-hover:bg-blue-800/50 rounded-2xl flex items-center justify-center transition-colors duration-200">
                    <Upload size={40} className="text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">Drop files here or click to browse</h3>
                    <p className="text-gray-600 dark:text-gray-300 mb-6">
                      Choose an image (JPG, PNG) or PDF file from your device<br />
                      <span className="text-sm text-blue-600 dark:text-blue-400">PDFs will be automatically converted to images</span>
                    </p>
                    <div className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-xl font-semibold shadow-lg hover:shadow-xl transition-all duration-200 inline-flex items-center space-x-2">
                      <FileImage size={20} />
                      <span>Browse Files</span>
                    </div>
                  </div>
                </div>
              </div>
            </label>
          </div>

          {/* Supported Formats */}
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6">
            <div className="flex items-center space-x-2 mb-6">
              <CheckCircle size={20} className="text-green-500" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Supported Formats</h3>
            </div>
            
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl">
                <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/50 rounded-lg flex items-center justify-center mx-auto mb-2">
                  <span className="text-sm font-bold text-blue-600 dark:text-blue-400">JPG</span>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-300">JPEG images</p>
              </div>
              
              <div className="text-center p-4 bg-green-50 dark:bg-green-900/20 rounded-xl">
                <div className="w-12 h-12 bg-green-100 dark:bg-green-900/50 rounded-lg flex items-center justify-center mx-auto mb-2">
                  <span className="text-sm font-bold text-green-600 dark:text-green-400">PNG</span>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-300">PNG images</p>
              </div>
              
              <div className="text-center p-4 bg-red-50 dark:bg-red-900/20 rounded-xl">
                <div className="w-12 h-12 bg-red-100 dark:bg-red-900/50 rounded-lg flex items-center justify-center mx-auto mb-2">
                  <span className="text-sm font-bold text-red-600 dark:text-red-400">PDF</span>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-300">PDF documents</p>
              </div>
              
              <div className="text-center p-4 bg-orange-50 dark:bg-orange-900/20 rounded-xl">
                <div className="w-12 h-12 bg-orange-100 dark:bg-orange-900/50 rounded-lg flex items-center justify-center mx-auto mb-2">
                  <span className="text-sm font-bold text-orange-600 dark:text-orange-400">10MB</span>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-300">Max file size</p>
              </div>
            </div>
          </div>

          {/* Upload Tips */}
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6">
            <div className="flex items-center space-x-2 mb-6">
              <AlertCircle size={20} className="text-amber-500" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Upload Tips</h3>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              <ul className="space-y-3 text-gray-600 dark:text-gray-300">
                <li className="flex items-center space-x-3">
                  <div className="w-2 h-2 bg-blue-500 rounded-full flex-shrink-0"></div>
                  <span>Ensure the receipt is clearly visible</span>
                </li>
                <li className="flex items-center space-x-3">
                  <div className="w-2 h-2 bg-blue-500 rounded-full flex-shrink-0"></div>
                  <span>PDF files work great for digital receipts</span>
                </li>
              </ul>
              <ul className="space-y-3 text-gray-600 dark:text-gray-300">
                <li className="flex items-center space-x-3">
                  <div className="w-2 h-2 bg-blue-500 rounded-full flex-shrink-0"></div>
                  <span>Higher resolution images give better results</span>
                </li>
                <li className="flex items-center space-x-3">
                  <div className="w-2 h-2 bg-blue-500 rounded-full flex-shrink-0"></div>
                  <span>Avoid blurry or rotated images</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Retry function for failed uploads - moved after processReceipt definition

  // Preview Mode - Show captured/uploaded image with processing options
  if (mode === 'preview' && capturedImage) {
    const isProcessing = processingState.stage === 'uploading' || processingState.stage === 'processing';
    const isCompleted = processingState.stage === 'completed';
    const isFailed = processingState.stage === 'failed';

    return (
      <div className="min-h-screen bg-neutral-50 dark:bg-gray-900 animate-fade-in">
        {/* Header */}
        <div className="bg-white shadow-soft border-b border-neutral-200 mobile-safe-top">
          <div className="container-app">
            <div className="flex items-center py-4">
              <button
                onClick={handleBackToSelection}
                className="btn btn-ghost btn-sm mr-3 touch-target"
                disabled={isProcessing}
              >
                <ArrowLeft size={20} />
              </button>
              <h1 className="text-page-title">Receipt Preview</h1>
            </div>
          </div>
        </div>

        <div className="container-app py-6 space-y-6">
          {/* Image Preview */}
          <div className="card overflow-hidden animate-slide-up">
            <ReceiptImagePreview
              imageUrl={capturedImage}
              alt="Receipt preview"
              className="w-full h-96 sm:h-[28rem] md:h-[32rem] lg:h-[36rem]"
            />
          </div>

          {/* Processing Status */}
          {(isProcessing || isCompleted || isFailed) && (
            <div className="card card-body animate-slide-up">
              <div className="flex items-center space-x-3 mb-4">
                {isProcessing && (
                  <Loader2 size={20} className="text-primary-500 animate-spin" />
                )}
                {isCompleted && (
                  <CheckCircle size={20} className="text-green-500" />
                )}
                {isFailed && (
                  <AlertCircle size={20} className="text-red-500" />
                )}
                <h4 className="text-card-title">
                  {isProcessing && 'Uploading Receipt'}
                  {isCompleted && 'Upload Complete'}
                  {isFailed && 'Upload Failed'}
                </h4>
              </div>

              {/* Enhanced Processing Status */}
              {(isProcessing || isCompleted || isFailed) && (
                <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-gray-800 dark:to-gray-700 rounded-xl p-6 border border-blue-100 dark:border-gray-600 animate-slide-up">
                  
                  {/* Status Header */}
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center space-x-3">
                      {isProcessing && (
                        <div className="animate-spin">
                          <Loader2 size={20} className="text-blue-600 dark:text-blue-400" />
                        </div>
                      )}
                      {isCompleted && (
                        <div className="bg-green-100 dark:bg-green-900 rounded-full p-1">
                          <CheckCircle size={20} className="text-green-600 dark:text-green-400" />
                        </div>
                      )}
                      {isFailed && (
                        <div className="bg-red-100 dark:bg-red-900 rounded-full p-1">
                          <AlertCircle size={20} className="text-red-600 dark:text-red-400" />
                        </div>
                      )}
                      
                      <div>
                        <h4 className={`font-semibold ${
                          isProcessing ? 'text-blue-900 dark:text-blue-100' : 
                          isCompleted ? 'text-green-900 dark:text-green-100' : 
                          'text-red-900 dark:text-red-100'
                        }`}>
                          {isProcessing ? 'Uploading Receipt' : 
                           isCompleted ? 'Upload Complete' : 
                           'Upload Failed'}
                        </h4>
                        <p className={`text-sm ${
                          isProcessing ? 'text-blue-700 dark:text-blue-300' : 
                          isCompleted ? 'text-green-700 dark:text-green-300' : 
                          'text-red-700 dark:text-red-300'
                        }`}>
                          {processingState.message}
                        </p>
                      </div>
                    </div>
                    
                    {/* Progress Percentage */}
                    {(isProcessing || isCompleted) && (
                      <div className={`text-lg font-bold ${
                        isCompleted ? 'text-green-600 dark:text-green-400' : 'text-blue-600 dark:text-blue-400'
                      }`}>
                        {processingState.progress}%
                      </div>
                    )}
                  </div>

                  {/* Progress Bar */}
                  {(isProcessing || isCompleted) && (
                    <div className="mb-4">
                      <div className="w-full bg-gray-200 dark:bg-gray-600 rounded-full h-3 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ease-out ${
                            isCompleted 
                              ? 'bg-gradient-to-r from-green-500 to-green-600' 
                              : 'bg-gradient-to-r from-blue-500 to-indigo-600'
                          } ${isProcessing ? 'animate-pulse' : ''}`}
                          style={{ width: `${processingState.progress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Error Details */}
                  {isFailed && processingState.error && (
                    <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
                      <div className="flex items-start space-x-2">
                        <AlertCircle size={16} className="text-red-600 dark:text-red-400 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-sm font-medium text-red-800 dark:text-red-200 mb-1">Error Details</p>
                          <p className="text-sm text-red-700 dark:text-red-300">{processingState.error}</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Receipt ID */}
                  {processingState.receiptId && (
                    <div className="mt-4 p-3 bg-white/50 dark:bg-gray-800/50 rounded-lg border border-gray-200 dark:border-gray-600">
                      <div className="flex items-center space-x-2">
                        <FileImage size={16} className="text-gray-500 dark:text-gray-400" />
                        <div>
                          <p className="text-xs font-medium text-gray-600 dark:text-gray-400 uppercase tracking-wide">Receipt ID</p>
                          <p className="text-sm font-mono text-gray-800 dark:text-gray-200">{processingState.receiptId}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-4 animate-slide-up" style={{ animationDelay: '0.1s' }}>
            {processingState.stage === 'idle' && (
              <button
                onClick={processReceipt}
                className="btn btn-primary btn-lg w-full touch-target"
              >
                <Upload size={20} />
                <span>Process Receipt</span>
              </button>
            )}

            {isFailed && capturedFile && (
              <RetryUploadButton
                file={capturedFile}
                onSuccess={(receiptId, extractedData) => {
                  setProcessingState({
                    stage: 'completed',
                    progress: 100,
                    message: 'Processing complete!',
                    receiptId,
                    extractedData,
                  });
                  
                  setTimeout(() => {
                    navigate('/expenses/new', {
                      state: {
                        receiptId,
                        imageData: capturedImage,
                        extractedData
                      }
                    });
                  }, 1500);
                }}
                onError={(error) => {
                  console.error('Retry failed:', error);
                }}
                className="w-full"
                variant="default"
                size="lg"
                showProgress={true}
              />
            )}

            {isCompleted && (
              <div className="flex items-center justify-center space-x-2 text-green-600 py-4">
                <CheckCircle size={20} />
                <span className="text-sm font-medium">Redirecting to expense form...</span>
              </div>
            )}

            <button
              onClick={handleRetake}
              disabled={isProcessing}
              className="btn btn-secondary btn-lg w-full touch-target"
            >
              Choose Different File
            </button>
          </div>

          {/* Processing Info - Only show when not processing */}
          {processingState.stage === 'idle' && (
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-gray-800 dark:to-gray-700 rounded-xl p-6 border border-blue-100 dark:border-gray-600 animate-slide-up" style={{ animationDelay: '0.2s' }}>
              <h4 className="text-card-title mb-4 flex items-center">
                <div className="w-6 h-6 bg-primary/10 rounded-lg flex items-center justify-center mr-3">
                  <span className="text-primary text-sm">🚀</span>
                </div>
                What happens next?
              </h4>
              <div className="space-y-3">
                <div className="flex items-start space-x-3">
                  <div className="w-6 h-6 bg-primary text-primary-foreground rounded-full flex items-center justify-center text-xs font-bold mt-0.5">1</div>
                  <div>
                    <p className="text-label">Secure Upload</p>
                    <p className="text-description">Receipt uploaded directly to AWS S3</p>
                  </div>
                </div>
                <div className="flex items-start space-x-3">
                  <div className="w-6 h-6 bg-primary text-primary-foreground rounded-full flex items-center justify-center text-xs font-bold mt-0.5">2</div>
                  <div>
                    <p className="text-label">AI Processing</p>
                    <p className="text-description">{getOcrMethodDisplayName(ocrMethod, llmModel)} extracts expense details automatically</p>
                  </div>
                </div>
                <div className="flex items-start space-x-3">
                  <div className="w-6 h-6 bg-primary text-primary-foreground rounded-full flex items-center justify-center text-xs font-bold mt-0.5">3</div>
                  <div>
                    <p className="text-label">Review & Edit</p>
                    <p className="text-description">Review and edit the extracted information</p>
                  </div>
                </div>
                <div className="flex items-start space-x-3">
                  <div className="w-6 h-6 bg-primary text-primary-foreground rounded-full flex items-center justify-center text-xs font-bold mt-0.5">4</div>
                  <div>
                    <p className="text-label">Submit for Approval</p>
                    <p className="text-description">Submit when ready for approval workflow</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Fallback - should not reach here
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
      <div className="text-center">
        <p className="text-gray-600">Loading...</p>
      </div>
    </div>
  );
};

export default CameraCapture;