import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Camera, Save, Send, AlertCircle, Upload, ArrowLeft, Plus, CheckCircle } from 'lucide-react';
import { format } from 'date-fns';
import { expenseApi, receiptApi } from '../utils/api';
import { ExpenseFormData, Expense, ExpenseCategory } from '../types';
import LoadingSpinner from '../components/LoadingSpinner';
import LoadingButton from '../components/LoadingButton';
import ErrorMessage from '../components/ErrorMessage';
import LoadingOverlay from '../components/LoadingOverlay';
import { useAsyncOperation } from '../hooks/useAsyncOperation';
import { useProcessingTimer } from '../hooks/useProcessingTimer';
import { handleApiError } from '../utils/errorHandler';
import { useAuth } from '../contexts/AuthContext';
import { showSuccess, showError } from '../utils/notifications';
import toast from 'react-hot-toast';
import { ReceiptImagePreview } from '../components/ReceiptImageViewer';
import { logger } from '../utils/logger';
import OCRDataInspector from '../components/OCRDataInspector';
import { getOcrMethodDisplayName } from '../utils/ocrMethodLabels';

const CreateExpense: React.FC = () => {

  const navigate = useNavigate();
  const location = useLocation();

  // Get the authenticated user from OIDC context
  const [user, setUser] = useState<{ userId: string; accessToken: string } | null>(null);
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [extractedData, setExtractedData] = useState<any>(null);
  const [hasStartedProcessing, setHasStartedProcessing] = useState(false);
  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const [selectedOcrMethod, setSelectedOcrMethod] = useState<string>('textract-expense');
  const [selectedLlmModel, setSelectedLlmModel] = useState<string>('');
  const processedReceiptIds = useRef(new Set<string>());

  // Processing timer hook
  const processingTimer = useProcessingTimer();
  const [finalProcessingTime, setFinalProcessingTime] = useState<number | null>(null);

  // Ensure timer is stopped when extractedData becomes available
  useEffect(() => {
    if (extractedData && processingTimer.isRunning && !finalProcessingTime) {
      const finalTime = processingTimer.stopTimer();
      setFinalProcessingTime(finalTime);
    }
  }, [extractedData, processingTimer.isRunning, finalProcessingTime]);



  // Get current user and token on component mount
  // Use the OIDC AuthContext
  const auth = useAuth();

  useEffect(() => {
    if (auth.isAuthenticated && auth.user) {
      // Removed infinite auth logging
      setUser({
        userId: auth.user.userId,
        accessToken: auth.user.accessToken,
      });
    } else if (!auth.isLoading && !auth.isAuthenticated) {
      logger.error('AUTH', 'User not authenticated');
    }
  }, [auth.isAuthenticated, auth.user, auth.isLoading]);

  // Async operation hooks
  const [receiptProcessingState, receiptProcessingActions] = useAsyncOperation({
    onSuccess: (data) => {
      if (data) {
        // Setting extracted data from query success

        // Stop the processing timer and get final time
        const finalTime = processingTimer.stopTimer();

        setFinalProcessingTime(finalTime);

        setExtractedData({
          ...data.extractedData,
          receiptId: data.receiptId
        });

        // Processing extracted data

        // Pre-fill form with extracted data
        if (data.extractedData?.vendorName) {
          // Setting merchant name from extracted data
          setValue('merchantName', data.extractedData.vendorName, { shouldValidate: true });
        }
        if (data.extractedData?.totalAmount) {
          // Setting amount from extracted data
          setValue('amount', data.extractedData.totalAmount, { shouldValidate: true });
        }
        if (data.extractedData?.receiptDate) {
          // Setting date from extracted data
          setValue('date', data.extractedData.receiptDate, { shouldValidate: true });
        }
        if (data.extractedData?.currency) {
          // Setting currency from extracted data
          setValue('currency', data.extractedData.currency, { shouldValidate: true });
        }

        // Use LLM-generated category if available, otherwise auto-categorize
        if (data.extractedData?.category) {
          // Setting LLM-generated category
          setValue('category', data.extractedData.category, { shouldValidate: true });
        } else if (data.extractedData?.vendorName) {
          const category = categorizeMerchant(data.extractedData.vendorName);
          // Setting fallback category
          setValue('category', category, { shouldValidate: true });
        }

        // Use LLM-generated title if available
        if (data.extractedData?.title) {
          // Setting LLM-generated title
          setValue('title', data.extractedData.title, { shouldValidate: true });
        } else if (data.extractedData?.expenseTitle) {
          // Setting expense title
          setValue('title', data.extractedData.expenseTitle, { shouldValidate: true });
        } else if (data.extractedData?.vendorName) {
          // Fallback to manual generation
          const currency = data.extractedData.currency || 'EUR';
          const amount = data.extractedData.totalAmount;
          const title = amount
            ? `${data.extractedData.vendorName} - ${getCurrencySymbol(currency)}${amount}`
            : data.extractedData.vendorName;
          // Setting fallback title
          setValue('title', title, { shouldValidate: true });
        }

        // Set description if available
        if (data.extractedData?.description) {
          // Setting LLM-generated description
          setValue('description', data.extractedData.description, { shouldValidate: true });
        } else {
          // No description found in extracted data
        }

        // Toast notifications removed - UI card will show the success message
      }
    },
    onError: (error) => {
      logger.error('RECEIPT_PROCESSING', 'Step Functions processing failed', error);
      handleApiError(error, { context: 'Processing receipt' });

      // Stop the processing timer on error
      processingTimer.stopTimer();

      // Show user-friendly error message
      const errorMessage = error?.message || 'Failed to extract data from receipt';
      if (errorMessage.includes('timeout') || errorMessage.includes('timed out')) {
        showError('Receipt processing is taking longer than expected. You can continue filling the form manually.');
      } else if (errorMessage.includes('failed') || errorMessage.includes('error')) {
        showError(`${getOcrMethodDisplayName(selectedOcrMethod, selectedLlmModel)} processing failed, but you can still create the expense manually.`);
      } else {
        showError('Failed to extract data from receipt. Please enter manually.');
      }

      // Reset processing state so user can continue
      setHasStartedProcessing(false);
    },
    showSuccessToast: false,
    showErrorToast: false
  });

  const [submitExpenseState, submitExpenseActions] = useAsyncOperation({
    onSuccess: () => {
      showSuccess('Expense submitted successfully!');
      navigate('/expenses', { state: { refreshExpenses: true } });
    },
    onError: (error) => {
      handleApiError(error, { context: 'Submitting expense' });
    },
    showSuccessToast: false
  });

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isValid }
  } = useForm<ExpenseFormData>({
    mode: 'onChange',
    defaultValues: {
      title: '',
      amount: 0,
      currency: 'EUR',
      date: format(new Date(), 'yyyy-MM-dd'),
      category: 'other',
      merchantName: '',
      description: '',
      paymentMethod: 'credit_card'
    }
  });

  // Watch currency for dynamic symbol display
  const selectedCurrency = watch('currency');

  // Helper function to get currency symbol for display
  const getCurrencySymbol = (currency: string) => {
    const symbols: { [key: string]: string } = {
      'USD': '$',
      'EUR': '€',
      'GBP': '£',
      'JPY': '¥',
      'CAD': 'C$',
      'AUD': 'A$',
      'CHF': 'CHF',
      'CNY': '¥',
      'SEK': 'kr',
      'NOK': 'kr',
      'DKK': 'kr'
    };
    return symbols[currency] || currency;
  };

  // Handle receipt data from camera capture
  useEffect(() => {

    const state = location.state as any;
    // Removed noisy logging that was causing infinite console spam

    if (state?.imageData) {
      // Image data found, setting receipt image
      setReceiptImage(state.imageData);

      // Capture OCR method and LLM model from navigation state
      if (state.ocrMethod) {
        setSelectedOcrMethod(state.ocrMethod);
      }
      if (state.llmModel) {
        setSelectedLlmModel(state.llmModel);
      }

      // Handle pre-extracted data from new S3 upload flow
      if (state.extractedData) {
        logger.info('RECEIPT', 'Pre-extracted data found, setting extracted data', state.extractedData);
        // Setting extracted data from navigation state
        setExtractedData({
          ...state.extractedData,
          receiptId: state.receiptId
        });

        // Pre-fill form with extracted data immediately
        if (state.extractedData.vendorName) {
          // Setting merchant name from state
          setValue('merchantName', state.extractedData.vendorName, { shouldValidate: true });
        }
        if (state.extractedData.totalAmount) {
          // Setting amount from state
          setValue('amount', state.extractedData.totalAmount, { shouldValidate: true });
        }
        if (state.extractedData.receiptDate) {
          // Setting date from state
          setValue('date', state.extractedData.receiptDate, { shouldValidate: true });
        }
        if (state.extractedData.currency) {
          // Setting currency from state
          setValue('currency', state.extractedData.currency, { shouldValidate: true });
        }

        // Use LLM-generated category if available, otherwise auto-categorize
        if (state.extractedData.category) {
          // Setting LLM-generated category from state
          setValue('category', state.extractedData.category, { shouldValidate: true });
        } else if (state.extractedData.vendorName) {
          const category = categorizeMerchant(state.extractedData.vendorName);
          // Setting fallback category from state
          setValue('category', category, { shouldValidate: true });
        }

        // Use LLM-generated title if available
        if (state.extractedData.title) {
          // Setting LLM-generated title from state
          setValue('title', state.extractedData.title, { shouldValidate: true });
        } else if (state.extractedData.expenseTitle) {
          // Setting expense title from state
          setValue('title', state.extractedData.expenseTitle, { shouldValidate: true });
        } else if (state.extractedData.vendorName) {
          // Fallback to manual generation
          const currency = state.extractedData.currency || 'EUR';
          const amount = state.extractedData.totalAmount;
          const title = amount
            ? `${state.extractedData.vendorName} - ${getCurrencySymbol(currency)}${amount}`
            : state.extractedData.vendorName;
          // Setting fallback title from state
          setValue('title', title, { shouldValidate: true });
        }

        // Set description if available
        if (state.extractedData.description) {
          // Setting LLM-generated description from state
          setValue('description', state.extractedData.description, { shouldValidate: true });
        } else {
          // No description found in state extracted data
        }

        // Toast notifications removed - UI card will show the success message
      } else if (state.processingFailed) {
        logger.warn('RECEIPT', 'Processing failed, but receipt uploaded successfully');
        toast(`${getOcrMethodDisplayName(selectedOcrMethod, selectedLlmModel)} processing failed, but you can still create the expense manually`, { icon: '⚠️' });
        // Set the receipt ID for manual expense creation
        setExtractedData({ receiptId: state.receiptId });
      } else if (state.receiptId && user && !extractedData && !processedReceiptIds.current.has(state.receiptId)) {
        logger.info('RECEIPT', 'Receipt ID found without extracted data, starting polling', { receiptId: state.receiptId });
        processedReceiptIds.current.add(state.receiptId);
        // Start polling for processing completion
        processReceiptData(state.receiptId);
      } else {
        // Online mode, waiting for user authentication before processing
      }
    } else {
      // No image data found in location state
    }
  }, [location.state, setValue, user]);

  // Receipt processing state
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingError, setProcessingError] = useState<string | null>(null);

  // Process receipt data after S3 upload
  const processReceiptData = async (receiptId: string) => {
    if (isProcessing) {
      // Already processing, skipping duplicate call
      return;
    }

    setIsProcessing(true);
    setProcessingError(null);

    // Reset any previous processing time and start the timer
    setFinalProcessingTime(null);
    processingTimer.startTimer();

    const maxAttempts = 30;
    const intervalMs = 2000;

    // Starting polling for receipt processing

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await receiptApi.getProcessingStatus(receiptId);

        if (response.success && response.data) {
          const responseData = response.data as any;
          const { status, extractedData: newExtractedData } = responseData || {};

          // Tracking polling progress for important status changes

          if (status === 'processed' && newExtractedData) {
            setExtractedData(newExtractedData);
            setIsProcessing(false);

            // Stop the processing timer and get final time
            const finalTime = processingTimer.stopTimer();
            setFinalProcessingTime(finalTime);

            // Pre-fill form with proper amount conversion
            if (newExtractedData.vendorName) setValue('merchantName', newExtractedData.vendorName, { shouldValidate: true });
            if (newExtractedData.totalAmount) setValue('amount', newExtractedData.totalAmount, { shouldValidate: true });
            if (newExtractedData.receiptDate) setValue('date', newExtractedData.receiptDate, { shouldValidate: true });
            if (newExtractedData.currency) setValue('currency', newExtractedData.currency, { shouldValidate: true });

            // Enhanced fields from LLM
            if (newExtractedData.title) setValue('title', newExtractedData.title, { shouldValidate: true });
            if (newExtractedData.category) setValue('category', newExtractedData.category, { shouldValidate: true });
            if (newExtractedData.description) setValue('description', newExtractedData.description, { shouldValidate: true });

            // Receipt processing completed successfully
            return;
          }

          if (status === 'failed') {
            setProcessingError('Receipt processing failed');
            setIsProcessing(false);
            processingTimer.stopTimer();
            // Receipt processing failed
            return;
          }
        } else {
          if (response.error?.message?.includes('400') || response.error?.message?.includes('Bad Request')) {
            setProcessingError('API error. Please try again.');
            setIsProcessing(false);
            processingTimer.stopTimer();
            // API error during polling
            return;
          }
        }

        // Wait before next attempt
        if (attempt < maxAttempts) {
          await new Promise(resolve => setTimeout(resolve, intervalMs));
        }

      } catch (error) {
        setProcessingError('Failed to check receipt status');
        setIsProcessing(false);
        processingTimer.stopTimer();
        // Error during polling
        return;
      }
    }

    // Max attempts reached
    setProcessingError('Processing timeout. Please try again.');
    setIsProcessing(false);
    processingTimer.stopTimer();
    // Polling timeout reached
  };



  const processReceiptImage = async (imageData: string, controller?: AbortController) => {
    logger.startGroup('RECEIPT', 'Processing Receipt Image');
    logger.info('RECEIPT', 'Processing started', {
      imageDataSize: `${imageData.length} characters`,
      userId: user?.userId,
      timestamp: new Date().toISOString()
    });

    try {
      logger.info('UPLOAD', 'Starting receipt upload and OCR processing');
      const uploadResult = await uploadReceiptImage(imageData);

      if (!uploadResult.success) {
        logger.error('RECEIPT', 'Processing failed', uploadResult.error);
        logger.endGroup('RECEIPT', 'Processing Receipt Image', false, uploadResult.error);
        throw new Error(uploadResult.error || 'Failed to process receipt');
      }

      // If we got extracted data immediately, use it
      if (uploadResult.extractedData) {
        logger.info('RECEIPT', 'Processing completed successfully with immediate data', uploadResult);
        logger.endGroup('RECEIPT', 'Processing Receipt Image', true, uploadResult);
        return uploadResult;
      }

      // If no immediate data, start polling for Step Functions completion
      if (uploadResult.receiptId && !uploadResult.extractedData) {
        logger.info('RECEIPT', 'Starting polling for Step Functions processing', { receiptId: uploadResult.receiptId });
        await processReceiptData(uploadResult.receiptId);
        return {
          success: true,
          receiptId: uploadResult.receiptId,
          extractedData: extractedData // This will be set by processReceiptData
        };
      }

      logger.info('RECEIPT', 'Processing completed successfully', uploadResult);
      logger.endGroup('RECEIPT', 'Processing Receipt Image', true, uploadResult);
      return uploadResult;
    } catch (error) {
      logger.error('RECEIPT', 'Processing error', error);
      logger.endGroup('RECEIPT', 'Processing Receipt Image', false, error);
      throw error;
    }
  };

  const pollForExtractedData = async (receiptId: string, maxAttempts: number = 30, intervalMs: number = 2000) => {
    // This function is deprecated - using startPolling instead
    return null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      // Note: Polling cancellation could be implemented here if needed

      try {
        logger.info('POLLING', `Polling attempt ${attempt}/${maxAttempts}`, { receiptId });

        // Call the receipt status API to check if Step Functions processing is complete
        // Making polling attempt for receipt status
        logger.info('POLLING', 'Making status API call', { receiptId, attempt });
        const response = await receiptApi.getProcessingStatus(receiptId);
        logger.info('POLLING', 'Status API response received', { receiptId, success: response.success });

        if (!response.success) {
          logger.warn('POLLING', `Status check failed on attempt ${attempt}`, response.error);

          // If it's an authentication error, stop polling immediately
          if (response.error?.message?.includes('401') || response.error?.message?.includes('Unauthorized')) {
            logger.error('POLLING', 'Authentication error - stopping polling', { receiptId, attempt });
            throw new Error('Authentication failed. Please refresh the page and try again.');
          }

          // If it's the last attempt, throw the error
          if (attempt === maxAttempts) {
            throw new Error(response.error?.message || 'Failed to get receipt status');
          }

          // Wait before next attempt
          await new Promise(resolve => setTimeout(resolve, intervalMs));
          continue;
        }

        const responseData = response.data as any;
        const status = responseData?.status;
        const extractedData = responseData?.extractedData;

        // Checking processing status

        logger.info('POLLING', `Status check result: ${status}`, {
          receiptId,
          attempt,
          status,
          hasExtractedData: !!extractedData,
          fullResponse: response.data
        });

        // Check if processing is complete
        if (status === 'processed' && extractedData) {
          // Processing completed successfully
          logger.info('POLLING', 'Processing completed successfully', { receiptId, extractedData });
          return extractedData;
        }

        // Check if processing failed
        if (status === 'failed' || status === 'error') {
          const errorMessage = (response.data as any)?.error || 'Receipt processing failed';
          // Processing failed
          logger.error('POLLING', 'Processing failed', { receiptId, status, error: errorMessage });
          throw new Error(errorMessage);
        }

        // If still processing, wait before next attempt
        if (status === 'processing' || status === 'uploaded') {
          // Still processing, waiting before next attempt
          logger.info('POLLING', `Still processing, waiting ${intervalMs}ms before next attempt`, { receiptId, status });
          await new Promise(resolve => setTimeout(resolve, intervalMs));
          continue;
        }

        // Unknown status - wait before next attempt
        logger.warn('POLLING', `Unknown status: ${status}`, { receiptId, status });
        await new Promise(resolve => setTimeout(resolve, intervalMs));

      } catch (error) {

        logger.error('POLLING', `Error on attempt ${attempt}`, { receiptId, error });

        // If it's the last attempt, throw the error
        if (attempt === maxAttempts) {
          throw error;
        }

        // Wait before next attempt
        await new Promise(resolve => setTimeout(resolve, intervalMs));
      }
    }

    // If we've exhausted all attempts
    const timeoutError = `Receipt processing timed out after ${maxAttempts} attempts (${(maxAttempts * intervalMs) / 1000}s)`;
    logger.error('POLLING', timeoutError, { receiptId });
    throw new Error(timeoutError);
  };

  const onSubmit = async (data: ExpenseFormData) => {
    // Validate form data before submission
    if (!data.title?.trim()) {
      toast.error('Title is required');
      return;
    }

    if (!data.amount || data.amount <= 0) {
      toast.error('Amount must be greater than 0');
      return;
    }

    if (!data.date) {
      toast.error('Date is required');
      return;
    }

    if (!data.category) {
      toast.error('Category is required');
      return;
    }

    submitExpenseActions.execute(() => saveExpense(data, 'submitted'));
  };



  const uploadReceiptImage = async (imageData: string): Promise<{ success: boolean; receiptId?: string; error?: string; extractedData?: any }> => {
    try {
      logger.info('UPLOAD', 'Converting image data to file object');
      // Convert base64 data URL to File object
      const response = await fetch(imageData);
      const blob = await response.blob();

      // Determine file type from data URL
      const mimeType = imageData.split(',')[0].split(':')[1].split(';')[0];
      const fileExtension = mimeType === 'application/pdf' ? 'pdf' : 'jpg';
      const fileName = `receipt-${Date.now()}.${fileExtension}`;

      const file = new File([blob], fileName, { type: mimeType });

      // Start comprehensive logging
      logger.info('UPLOAD', 'Starting receipt upload', {
        fileName: file.name,
        fileSize: file.size,
        source: 'create_expense_page',
        userId: user?.userId
      });

      // Validate file before upload
      logger.info('UPLOAD', 'Validating file');
      const validationResult = validateReceiptFile(file);
      if (!validationResult.isValid) {
        logger.error('UPLOAD', 'File validation failed', validationResult.error);
        throw new Error(validationResult.error);
      }
      logger.info('UPLOAD', 'File validation passed');

      // Prepare metadata
      const metadata = {
        source: 'camera_capture',
        timestamp: new Date().toISOString(),
        fileType: file.type,
        fileName: file.name,
        userId: user?.userId
      };

      logger.info('UPLOAD', 'Calling receipt API', metadata);

      // Use the new S3 direct upload flow
      logger.info('API', 'POST /receipts/upload-url', { fileName: file.name, fileSize: file.size });

      const { ReceiptUploader } = await import('../utils/s3-upload');
      const uploadResponse = await ReceiptUploader.uploadAndProcess(file, {
        onProgress: (progress) => {
          logger.info('UPLOAD', `Upload progress: ${progress.percentage}%`, progress);
        },
        onStatusUpdate: (status) => {
          logger.info('UPLOAD', `Processing status: ${status.status}`, status);
        }
      });

      logger.info('API', 'Response: POST /receipts/upload-url', {
        success: true,
        uploadTime: uploadResponse.uploadTime || 0
      });

      logger.info('UPLOAD', 'Full API response structure', {
        receiptId: uploadResponse.receiptId,
        status: uploadResponse.status,
        hasExtractedData: !!uploadResponse.extractedData,
        uploadTime: uploadResponse.uploadTime,
        fullResponse: uploadResponse
      });

      // The new S3 upload flow returns the data directly
      logger.info('UPLOAD', 'Receipt data from S3 upload', {
        receiptId: uploadResponse.receiptId,
        status: uploadResponse.status,
        hasExtractedData: !!uploadResponse.extractedData,
        extractedDataKeys: uploadResponse.extractedData ? Object.keys(uploadResponse.extractedData) : [],
        fullReceiptData: uploadResponse
      });

      logger.info('UPLOAD', 'Receipt upload completed', {
        receiptId: uploadResponse.receiptId,
        hasExtractedData: !!uploadResponse.extractedData,
        extractedFields: uploadResponse.extractedData ? Object.keys(uploadResponse.extractedData) : []
      });

      return {
        success: true,
        receiptId: uploadResponse.receiptId,
        extractedData: uploadResponse.extractedData
      };

    } catch (error) {
      logger.error('UPLOAD', 'Receipt upload failed', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Upload failed'
      };
    }
  };

  // File validation function for receipts
  const validateReceiptFile = (file: File): { isValid: boolean; error?: string } => {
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

    return { isValid: true };
  };

  // Handle direct file upload from CreateExpense page
  const handleDirectFileUpload = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file
    const validationResult = validateReceiptFile(file);
    if (!validationResult.isValid) {
      toast.error(validationResult.error || 'Invalid file');
      return;
    }

    // Convert file to data URL for preview
    const reader = new FileReader();
    reader.onload = async (e) => {
      const result = e.target?.result as string;
      setReceiptImage(result);

      // Start processing immediately
      if (user) {
        setHasStartedProcessing(true);
        // Reset any previous processing time and start the timer
        setFinalProcessingTime(null);
        processingTimer.startTimer();
        receiptProcessingActions.execute(() => processReceiptImage(result));
      }
    };
    reader.readAsDataURL(file);
  }, [user]);

  const categorizeMerchant = (merchantName: string): ExpenseCategory => {
    if (!merchantName) return 'other';

    const name = merchantName.toLowerCase();

    // Food/snacks/meals keywords
    if (name.includes('restaurant') || name.includes('cafe') || name.includes('coffee') ||
      name.includes('pizza') || name.includes('burger') || name.includes('food') ||
      name.includes('diner') || name.includes('bistro') || name.includes('grill') ||
      name.includes('snack') || name.includes('meal') || name.includes('lunch') ||
      name.includes('dinner') || name.includes('breakfast') || name.includes('starbucks')) {
      return 'meals';
    }

    // Hotel/accommodation keywords
    if (name.includes('hotel') || name.includes('inn') || name.includes('resort') ||
      name.includes('lodge') || name.includes('motel') || name.includes('accommodation') ||
      name.includes('stay') || name.includes('room')) {
      return 'accommodation';
    }

    // Transportation keywords
    if (name.includes('airline') || name.includes('airport') || name.includes('taxi') ||
      name.includes('uber') || name.includes('lyft') || name.includes('rental') ||
      name.includes('gas') || name.includes('fuel') || name.includes('transport') ||
      name.includes('bus') || name.includes('train') || name.includes('car') ||
      name.includes('flight') || name.includes('petrol')) {
      return 'travel';
    }

    return 'other';
  };

  const saveExpense = async (expenseData: ExpenseFormData, status: 'submitted' = 'submitted'): Promise<Expense> => {
    try {


      // Get receipt ID from extracted data or location state
      const state = location.state as any;
      const receiptId = extractedData?.receiptId || state?.receiptId;

      logger.info('EXPENSE', 'Saving expense with receipt data', {
        hasReceiptId: !!receiptId,
        receiptId: receiptId,
        hasExtractedData: !!extractedData,
        extractedDataKeys: extractedData ? Object.keys(extractedData) : [],
        status: status
      });

      // Prepare expense data for API
      const apiExpenseData = {
        title: expenseData.title,
        amount: expenseData.amount,
        currency: expenseData.currency,
        category: expenseData.category,
        expenseDate: expenseData.date,
        merchantName: expenseData.merchantName || undefined,
        description: expenseData.description || undefined,
        paymentMethod: expenseData.paymentMethod || undefined,
        status: status,
        receiptId: receiptId || undefined,
        // Include OCR metadata if available
        ocrMetadata: extractedData?._ocrMetadata || undefined,
      };

      const response = await expenseApi.create(apiExpenseData);

      if (!response.success) {
        throw new Error(response.error?.message || 'Failed to save expense');
      }


      return response.data as Expense;
    } catch (error) {
      console.error('❌ Failed to save expense:', error);
      throw error;
    }
  };

  const categories = [
    { value: 'travel', label: 'Transportation' },
    { value: 'accommodation', label: 'Accommodation' },
    { value: 'meals', label: 'Snacks and Meals' },
    { value: 'other', label: 'Other' },
  ];

  const paymentMethods = [
    { value: 'credit_card', label: 'Credit Card' },
    { value: 'debit_card', label: 'Debit Card' },
    { value: 'cash', label: 'Cash' },
    { value: 'bank_transfer', label: 'Bank Transfer' },
  ];

  return (
    <>
      {/* Full-Screen Loading Overlay for Receipt Processing */}
      <LoadingOverlay
        isVisible={receiptProcessingState.loading || isProcessing}
        message={`${getOcrMethodDisplayName(selectedOcrMethod, selectedLlmModel)} is Processing Your Receipt`}
        variant="receipt"
        backdrop={true}
        showTimer={true}
        startTime={processingTimer.startTime || undefined}
        onCancel={() => {
          receiptProcessingActions.reset();
          setHasStartedProcessing(false);
          setIsProcessing(false);
          processingTimer.resetTimer();
          toast('Processing cancelled. You can fill the form manually.', { icon: 'ℹ️' });
        }}
        cancelLabel="Skip Processing"
      />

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
              <div className="w-16 h-16 bg-green-100 dark:bg-green-900/50 rounded-full flex items-center justify-center mx-auto mb-4">
                <Plus size={32} className="text-green-600 dark:text-green-400" />
              </div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Create Expense</h1>
              <p className="text-gray-600 dark:text-gray-300">Add a new expense with receipt processing</p>
            </div>
          </div>

          {/* Receipt Processing Error */}
          {receiptProcessingState.error && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-2xl p-6">
              <div className="flex items-start space-x-3">
                <AlertCircle size={20} className="text-red-600 dark:text-red-400 mt-0.5 flex-shrink-0" />
                <div className="flex-1">
                  <h4 className="font-semibold text-red-800 dark:text-red-300">Receipt Processing Failed</h4>
                  <p className="text-red-700 dark:text-red-400 mt-1">{receiptProcessingState.error}</p>
                  <div className="flex space-x-3 mt-3">
                    <button
                      onClick={receiptProcessingActions.retry}
                      className="text-sm bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded-lg transition-colors"
                    >
                      Retry
                    </button>
                    <button
                      onClick={receiptProcessingActions.clearError}
                      className="text-sm text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 transition-colors"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Receipt Preview */}
          {receiptImage && (
            <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Receipt</h3>
                {isProcessing && (
                  <div className="flex items-center space-x-3 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/50 px-4 py-2 rounded-xl border border-blue-200 dark:border-blue-800">
                    <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                    <span className="text-sm font-medium">{getOcrMethodDisplayName(selectedOcrMethod, selectedLlmModel)} is processing your receipt...</span>
                  </div>
                )}
              </div>
              <ReceiptImagePreview
                imageUrl={receiptImage}
                alt="Receipt"
                className="w-full h-96 sm:h-[28rem] md:h-[32rem] lg:h-[36rem] bg-gray-50 dark:bg-gray-700 rounded-xl"
              />

              {extractedData && (() => {
                // Use finalProcessingTime if available, otherwise use current elapsedTime
                const displayTime = finalProcessingTime && finalProcessingTime > 0 
                  ? finalProcessingTime 
                  : processingTimer.elapsedTime > 0 
                    ? processingTimer.elapsedTime 
                    : null;
                

                
                const timeMessage = displayTime && displayTime > 0
                  ? ` in ${displayTime} seconds`
                  : '';

                return (
                  <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl p-4 mt-4">
                    <div className="flex items-center space-x-2">
                      <CheckCircle size={20} className="text-green-600 dark:text-green-400" />
                      <div>
                        <h4 className="font-semibold text-green-800 dark:text-green-300">
                          Data Extracted by {getOcrMethodDisplayName(selectedOcrMethod, selectedLlmModel)}{timeMessage}
                        </h4>
                        <p className="text-green-700 dark:text-green-400 text-sm">
                          Receipt processed with {Math.round(extractedData.confidence || 0)}% confidence
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Add Receipt Options */}
          {!receiptImage && (
            <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-6">Add Receipt</h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Camera Capture Option */}
                <button
                  onClick={() => navigate('/camera')}
                  className="group bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 hover:from-blue-100 hover:to-indigo-100 dark:hover:from-blue-800/30 dark:hover:to-indigo-800/30 border border-blue-200 dark:border-blue-700 rounded-xl p-6 transition-all duration-200 hover:shadow-lg hover:scale-105"
                >
                  <Camera size={32} className="mx-auto text-blue-600 dark:text-blue-400 mb-3" />
                  <p className="font-semibold text-gray-900 dark:text-white mb-1">Take Photo</p>
                  <p className="text-sm text-gray-600 dark:text-gray-300">Use camera to capture receipt</p>
                </button>

                {/* File Upload Option */}
                <label className="block">
                  <input
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,application/pdf"
                    onChange={handleDirectFileUpload}
                    className="sr-only"
                  />
                  <div className="group bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-900/20 dark:to-emerald-900/20 hover:from-green-100 hover:to-emerald-100 dark:hover:from-green-800/30 dark:hover:to-emerald-800/30 border border-green-200 dark:border-green-700 rounded-xl p-6 transition-all duration-200 hover:shadow-lg hover:scale-105 cursor-pointer">
                    <Upload size={32} className="mx-auto text-green-600 dark:text-green-400 mb-3" />
                    <p className="font-semibold text-gray-900 dark:text-white mb-1">Upload File</p>
                    <p className="text-sm text-gray-600 dark:text-gray-300">Select image or PDF from device</p>
                  </div>
                </label>
              </div>
            </div>
          )}

          {/* Expense Form */}
          <div className="bg-white/90 dark:bg-gray-800/90 backdrop-blur-md rounded-3xl shadow-xl border border-white/30 dark:border-gray-700/30 p-8 hover:shadow-2xl transition-all duration-300">
            <div className="flex items-center space-x-3 mb-8">
              <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center">
                <Send size={20} className="text-white" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">Expense Details</h3>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">

              {/* Title Field */}
              <div className="space-y-3">
                <label className="block text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wide">
                  Title <span className="text-red-500">*</span>
                </label>
                <input
                  {...register('title', {
                    required: 'Title is required',
                    minLength: { value: 3, message: 'Title must be at least 3 characters' },
                    maxLength: { value: 100, message: 'Title must be less than 100 characters' }
                  })}
                  className="w-full px-5 py-4 bg-gradient-to-r from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-600 border-2 border-gray-200 dark:border-gray-600 rounded-2xl focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 hover:border-gray-300 dark:hover:border-gray-500 transition-all duration-300 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 font-medium"
                  placeholder="Enter expense title"
                />
                {errors.title && (
                  <p className="text-sm text-red-600 dark:text-red-400 flex items-center space-x-1">
                    <AlertCircle size={14} />
                    <span>{errors.title.message}</span>
                  </p>
                )}
              </div>

              {/* Amount and Currency */}
              <div className="bg-gradient-to-r from-blue-50/50 to-purple-50/50 dark:from-blue-900/20 dark:to-purple-900/20 rounded-2xl p-6 border border-blue-100 dark:border-blue-800/30">
                <h4 className="text-lg font-bold text-gray-800 dark:text-gray-200 mb-4 flex items-center space-x-2">
                  <div className="w-6 h-6 bg-green-500 rounded-lg flex items-center justify-center">
                    <span className="text-white text-xs font-bold">$</span>
                  </div>
                  <span>Amount & Currency</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <label className="block text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wide">
                      Amount <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-5 top-1/2 transform -translate-y-1/2 text-gray-600 dark:text-gray-300 font-bold text-lg">
                        {getCurrencySymbol(selectedCurrency)}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        {...register('amount', {
                          required: 'Amount is required',
                          min: { value: 0.01, message: 'Amount must be greater than 0' },
                          max: { value: 10000, message: 'Amount must be less than 10,000' },
                          valueAsNumber: true
                        })}
                        className="w-full pl-12 pr-5 py-4 bg-white dark:bg-gray-800 border-2 border-gray-200 dark:border-gray-600 rounded-2xl focus:outline-none focus:ring-4 focus:ring-green-500/20 focus:border-green-500 hover:border-gray-300 dark:hover:border-gray-500 transition-all duration-300 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 font-bold text-lg"
                        placeholder="0.00"
                      />
                    </div>
                    {errors.amount && (
                      <p className="text-sm text-red-600 dark:text-red-400 flex items-center space-x-1">
                        <AlertCircle size={14} />
                        <span>{errors.amount.message}</span>
                      </p>
                    )}
                  </div>

                  <div className="space-y-3">
                    <label className="block text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wide">
                      Currency <span className="text-red-500">*</span>
                    </label>
                    <select
                      {...register('currency', { required: 'Currency is required' })}
                      className="w-full px-5 py-4 bg-white dark:bg-gray-800 border-2 border-gray-200 dark:border-gray-600 rounded-2xl focus:outline-none focus:ring-4 focus:ring-green-500/20 focus:border-green-500 hover:border-gray-300 dark:hover:border-gray-500 transition-all duration-300 text-gray-900 dark:text-white font-medium"
                    >
                      <option value="EUR">EUR (€)</option>
                      <option value="USD">USD ($)</option>
                      <option value="GBP">GBP (£)</option>
                      <option value="JPY">JPY (¥)</option>
                      <option value="CAD">CAD (C$)</option>
                      <option value="AUD">AUD (A$)</option>
                      <option value="CHF">CHF</option>
                      <option value="CNY">CNY (¥)</option>
                      <option value="SEK">SEK (kr)</option>
                      <option value="NOK">NOK (kr)</option>
                      <option value="DKK">DKK (kr)</option>
                    </select>
                    {errors.currency && (
                      <p className="text-sm text-red-600 dark:text-red-400 flex items-center space-x-1">
                        <AlertCircle size={14} />
                        <span>{errors.currency.message}</span>
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Date and Category */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-3">
                  <label className="block text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wide">
                    Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    {...register('date', {
                      required: 'Date is required',
                      validate: (value) => {
                        const selectedDate = new Date(value);
                        const today = new Date();
                        const oneYearAgo = new Date();
                        oneYearAgo.setFullYear(today.getFullYear() - 1);

                        if (selectedDate > today) {
                          return 'Date cannot be in the future';
                        }
                        if (selectedDate < oneYearAgo) {
                          return 'Date cannot be more than one year ago';
                        }
                        return true;
                      }
                    })}
                    className="w-full px-5 py-4 bg-gradient-to-r from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-600 border-2 border-gray-200 dark:border-gray-600 rounded-2xl focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 hover:border-gray-300 dark:hover:border-gray-500 transition-all duration-300 text-gray-900 dark:text-white font-medium"
                  />
                  {errors.date && (
                    <p className="text-sm text-red-600 dark:text-red-400 flex items-center space-x-1">
                      <AlertCircle size={14} />
                      <span>{errors.date.message}</span>
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <label className="block text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wide">
                    Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    {...register('category', { required: 'Category is required' })}
                    className="w-full px-5 py-4 bg-gradient-to-r from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-600 border-2 border-gray-200 dark:border-gray-600 rounded-2xl focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 hover:border-gray-300 dark:hover:border-gray-500 transition-all duration-300 text-gray-900 dark:text-white font-medium"
                  >
                    {categories.map(category => (
                      <option key={category.value} value={category.value}>
                        {category.label}
                      </option>
                    ))}
                  </select>
                  {errors.category && (
                    <p className="text-sm text-red-600 dark:text-red-400 flex items-center space-x-1">
                      <AlertCircle size={14} />
                      <span>{errors.category.message}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Merchant and Payment Method */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-3">
                  <label className="block text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wide">
                    Merchant Name
                  </label>
                  <input
                    {...register('merchantName', {
                      maxLength: { value: 100, message: 'Merchant name must be less than 100 characters' }
                    })}
                    className="w-full px-5 py-4 bg-gradient-to-r from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-600 border-2 border-gray-200 dark:border-gray-600 rounded-2xl focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 hover:border-gray-300 dark:hover:border-gray-500 transition-all duration-300 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 font-medium"
                    placeholder="Enter merchant name"
                  />
                  {errors.merchantName && (
                    <p className="text-sm text-red-600 dark:text-red-400 flex items-center space-x-1">
                      <AlertCircle size={14} />
                      <span>{errors.merchantName.message}</span>
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <label className="block text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wide">
                    Payment Method
                  </label>
                  <select
                    {...register('paymentMethod')}
                    className="w-full px-5 py-4 bg-gradient-to-r from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-600 border-2 border-gray-200 dark:border-gray-600 rounded-2xl focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 hover:border-gray-300 dark:hover:border-gray-500 transition-all duration-300 text-gray-900 dark:text-white font-medium"
                  >
                    {paymentMethods.map(method => (
                      <option key={method.value} value={method.value}>
                        {method.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Description Field */}
              <div className="space-y-3">
                <label className="block text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wide">
                  Description
                </label>
                <textarea
                  {...register('description', {
                    maxLength: { value: 500, message: 'Description must be less than 500 characters' }
                  })}
                  rows={4}
                  className="w-full px-5 py-4 bg-gradient-to-r from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-600 border-2 border-gray-200 dark:border-gray-600 rounded-2xl focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 hover:border-gray-300 dark:hover:border-gray-500 transition-all duration-300 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 resize-none font-medium"
                  placeholder="Add any additional notes..."
                />
                {errors.description && (
                  <p className="text-sm text-red-600 dark:text-red-400 flex items-center space-x-1">
                    <AlertCircle size={14} />
                    <span>{errors.description.message}</span>
                  </p>
                )}
              </div>

              {/* Submit Button */}
              <div className="pt-8">
                <button
                  type="submit"
                  disabled={submitExpenseState.loading || !isValid}
                  className="group relative w-full bg-gradient-to-r from-green-500 via-green-600 to-emerald-600 hover:from-green-600 hover:via-green-700 hover:to-emerald-700 disabled:from-gray-400 disabled:via-gray-500 disabled:to-gray-600 text-white px-8 py-5 rounded-2xl font-bold text-lg shadow-2xl hover:shadow-green-500/25 disabled:shadow-none transition-all duration-300 flex items-center justify-center space-x-3 transform hover:scale-[1.02] disabled:scale-100 hover:-translate-y-1 disabled:translate-y-0"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-white/20 to-transparent rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                  {submitExpenseState.loading ? (
                    <>
                      <div className="w-6 h-6 border-3 border-white border-t-transparent rounded-full animate-spin"></div>
                      <span className="relative z-10">Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Send size={24} className="relative z-10 group-hover:rotate-12 transition-transform duration-300" />
                      <span className="relative z-10">Submit Expense</span>
                      <div className="absolute right-4 opacity-0 group-hover:opacity-100 transition-all duration-300 transform translate-x-2 group-hover:translate-x-0">
                        <div className="w-2 h-2 bg-white rounded-full"></div>
                      </div>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* OCR Insights */}
            {extractedData?._ocrMetadata && (
              <div className="mt-6">
                <OCRDataInspector ocrMetadata={extractedData._ocrMetadata} />
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
};

export default CreateExpense;