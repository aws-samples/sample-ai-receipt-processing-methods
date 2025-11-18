// Auth token will be provided by the auth context

// Type definitions for S3 upload utility
export interface PresignedUrlRequest {
  filename: string;
  contentType: string;
  fileSize: number;
}

export interface PresignedUrlResponse {
  uploadUrl: string;
  receiptId: string;
  fields: Record<string, string>;
  expiresIn: number;
}

export interface UploadProgress {
  loaded: number;
  total: number;
  percentage: number;
  stage: 'preparing' | 'uploading' | 'processing' | 'completed' | 'failed';
}

export interface ReceiptStatus {
  receiptId: string;
  status: 'uploaded' | 'processing' | 'processed' | 'failed';
  extractedData?: any;
  errorMessage?: string;
  updatedAt: string;
  processingProgress?: {
    currentStep: string;
    completedSteps: string[];
    totalSteps: number;
  };
}

export interface UploadOptions {
  onProgress?: (progress: UploadProgress) => void;
  onStatusUpdate?: (status: ReceiptStatus) => void;
  maxRetries?: number;
  retryDelay?: number;
  pollInterval?: number;
  maxPollTime?: number;
  ocrMethod?: string;
  llmModel?: string;
}

export interface UploadResult {
  receiptId: string;
  status: 'uploaded' | 'processing' | 'processed' | 'failed';
  extractedData?: any;
  uploadTime: number;
  processingTime?: number;
}

// Custom error classes for better error handling
export class UploadError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode?: number,
    public retryable: boolean = false
  ) {
    super(message);
    this.name = 'UploadError';
  }
}

export class ProcessingError extends Error {
  constructor(
    message: string,
    public receiptId: string,
    public code: string = 'PROCESSING_FAILED'
  ) {
    super(message);
    this.name = 'ProcessingError';
  }
}

/**
 * Enhanced S3 Direct Upload Utility for Receipt Processing
 * 
 * This utility handles the complete receipt upload and processing flow:
 * 1. File validation
 * 2. Presigned URL generation
 * 3. Direct S3 upload with progress tracking
 * 4. Processing status polling
 * 5. Error handling and retry logic
 */
export class ReceiptUploader {
  private static readonly DEFAULT_OPTIONS: Required<UploadOptions> = {
    onProgress: () => {},
    onStatusUpdate: () => {},
    maxRetries: 3,
    retryDelay: 1000,
    pollInterval: 2000, // 2 seconds
    maxPollTime: 300000, // 5 minutes
  };

  private static readonly SUPPORTED_TYPES = [
    'image/jpeg',
    'image/jpg', 
    'image/png',
    'image/webp',
    'application/pdf'
  ];

  private static readonly MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
  private static readonly MIN_FILE_SIZE = 1024; // 1KB

  /**
   * Validate file before upload
   */
  private static validateFile(file: File): void {
    if (!file) {
      throw new UploadError('No file provided', 'NO_FILE');
    }

    if (!this.SUPPORTED_TYPES.includes(file.type)) {
      throw new UploadError(
        `Unsupported file type: ${file.type}. Supported types: ${this.SUPPORTED_TYPES.join(', ')}`,
        'INVALID_FILE_TYPE'
      );
    }

    if (file.size > this.MAX_FILE_SIZE) {
      throw new UploadError(
        `File too large: ${Math.round(file.size / 1024 / 1024)}MB. Maximum size: ${this.MAX_FILE_SIZE / 1024 / 1024}MB`,
        'FILE_TOO_LARGE'
      );
    }

    if (file.size < this.MIN_FILE_SIZE) {
      throw new UploadError(
        `File too small: ${file.size} bytes. Minimum size: ${this.MIN_FILE_SIZE} bytes`,
        'FILE_TOO_SMALL'
      );
    }
  }

  /**
   * Token getter function - will be set by auth context
   */
  private static tokenGetter: (() => string | null) | null = null;

  /**
   * Set the token getter function (called by auth context)
   */
  static setTokenGetter(tokenGetter: () => string | null) {
    this.tokenGetter = tokenGetter;
  }

  /**
   * Get authentication token from auth context
   */
  private static async getAuthToken(): Promise<string> {
    try {
      if (!this.tokenGetter) {
        throw new UploadError('Auth context not initialized', 'AUTH_NOT_INITIALIZED');
      }

      const token = this.tokenGetter();
      
      if (!token) {
        throw new UploadError('No authentication token available', 'AUTH_TOKEN_MISSING');
      }
      
      return token;
    } catch (error) {
      console.error('Failed to get auth token:', error);
      throw new UploadError('Authentication failed', 'AUTH_FAILED');
    }
  }

  /**
   * Get presigned URL for direct S3 upload
   */
  private static async getPresignedUrl(file: File, options?: UploadOptions): Promise<PresignedUrlResponse> {
    const request: any = {
      filename: file.name,
      contentType: file.type,
      fileSize: file.size,
    };

    // Include OCR preferences if provided
    if (options?.ocrMethod) {
      request.ocrMethod = options.ocrMethod;
      // Including OCR method in request
    }
    if (options?.llmModel) {
      request.llmModel = options.llmModel;
      // Including LLM model in request
    }

    try {
      const token = await this.getAuthToken();
      
      // Get the API base URL from window.AWS_CONFIG
      const awsConfig = (window as any).AWS_CONFIG;
      if (!awsConfig?.apiUrl) {
        throw new UploadError('AWS_CONFIG.apiUrl is not configured', 'CONFIG_ERROR', 500, false);
      }
      const fullUrl = `${awsConfig.apiUrl}/receipts/upload-url`;
      
      // Making presigned URL request
      
      const response = await fetch(fullUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify(request),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new UploadError(
          errorData.message || `Failed to get upload URL: ${response.statusText}`,
          'PRESIGNED_URL_FAILED',
          response.status,
          response.status >= 500 || response.status === 429
        );
      }

      return await response.json();
    } catch (error) {
      if (error instanceof UploadError) {
        throw error;
      }
      throw new UploadError(
        'Network error while getting upload URL',
        'NETWORK_ERROR',
        undefined,
        true
      );
    }
  }

  /**
   * Upload file directly to S3 with progress tracking
   */
  private static async uploadToS3(
    file: File,
    uploadData: PresignedUrlResponse,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      
      // Preparing S3 upload with presigned URL
      
      // Add all presigned URL fields first
      Object.entries(uploadData.fields).forEach(([key, value]) => {
        // Adding upload field
        formData.append(key, value);
      });
      
      // Add the file last (S3 requirement)
      formData.append('file', file);
      // File added to form data

      const xhr = new XMLHttpRequest();
      let uploadStartTime = Date.now();

      // Track upload progress
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && onProgress) {
          const progress: UploadProgress = {
            loaded: event.loaded,
            total: event.total,
            percentage: Math.round((event.loaded / event.total) * 100),
            stage: event.loaded === event.total ? 'processing' : 'uploading',
          };
          // Upload progress updated
          onProgress(progress);
        }
      });

      // Handle successful upload
      xhr.addEventListener('load', () => {
        // S3 upload completed
        
        if (xhr.status >= 200 && xhr.status < 300) {
          console.log(`✅ File uploaded to S3 in ${Date.now() - uploadStartTime}ms`);
          resolve();
        } else {
          console.error('❌ S3 Upload failed with status:', xhr.status);
          console.error('❌ Response body:', xhr.responseText);
          
          const error = new UploadError(
            `S3 upload failed: ${xhr.statusText}`,
            'S3_UPLOAD_FAILED',
            xhr.status,
            xhr.status >= 500
          );
          reject(error);
        }
      });

      // Handle upload errors
      xhr.addEventListener('error', () => {
        console.error('❌ S3 Upload network error');
        console.error('❌ XHR Status:', xhr.status);
        console.error('❌ XHR Response:', xhr.responseText);
        
        reject(new UploadError(
          'Network error during S3 upload',
          'S3_NETWORK_ERROR',
          undefined,
          true
        ));
      });

      // Handle upload timeout
      xhr.addEventListener('timeout', () => {
        console.error('❌ S3 Upload timeout');
        reject(new UploadError(
          'S3 upload timed out',
          'S3_UPLOAD_TIMEOUT',
          undefined,
          true
        ));
      });

      // Configure and send request
      xhr.timeout = 60000; // 60 second timeout
      // Opening POST request to S3
      xhr.open('POST', uploadData.uploadUrl);
      
      // Sending form data to S3
      xhr.send(formData);
    });
  }

  /**
   * Get current processing status for a receipt
   */
  static async getReceiptStatus(receiptId: string): Promise<ReceiptStatus> {
    try {
      const token = await this.getAuthToken();
      
      // Get the API base URL from window.AWS_CONFIG
      const awsConfig = (window as any).AWS_CONFIG;
      if (!awsConfig?.apiUrl) {
        throw new ProcessingError('AWS_CONFIG.apiUrl is not configured', receiptId, 'CONFIG_ERROR');
      }
      const fullUrl = `${awsConfig.apiUrl}/receipts/${receiptId}/status`;
      
      const response = await fetch(fullUrl, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new UploadError(
          `Failed to get receipt status: ${response.statusText}`,
          'STATUS_FETCH_FAILED',
          response.status
        );
      }

      return await response.json();
    } catch (error) {
      if (error instanceof UploadError) {
        throw error;
      }
      throw new UploadError(
        'Network error while fetching status',
        'NETWORK_ERROR',
        undefined,
        true
      );
    }
  }

  /**
   * Poll for processing status with configurable options
   */
  static async pollProcessingStatus(
    receiptId: string,
    options: Partial<UploadOptions> = {}
  ): Promise<ReceiptStatus> {
    const opts = { ...this.DEFAULT_OPTIONS, ...options };
    const startTime = Date.now();
    const maxEndTime = startTime + opts.maxPollTime;

    // Starting status polling for receipt

    while (Date.now() < maxEndTime) {
      try {
        const status = await this.getReceiptStatus(receiptId);
        
        // Notify about status update
        opts.onStatusUpdate(status);

        // Check if processing is complete
        if (status.status === 'processed') {
          // Receipt processing completed
          return status;
        }

        if (status.status === 'failed') {
          throw new ProcessingError(
            status.errorMessage || 'Receipt processing failed',
            receiptId
          );
        }

        // Wait before next poll
        await new Promise(resolve => setTimeout(resolve, opts.pollInterval));

      } catch (error) {
        if (error instanceof ProcessingError) {
          throw error;
        }
        
        console.warn('Status polling error:', error);
        // Continue polling on network errors
        await new Promise(resolve => setTimeout(resolve, opts.pollInterval));
      }
    }

    throw new ProcessingError(
      `Processing timeout after ${opts.maxPollTime / 1000} seconds`,
      receiptId,
      'PROCESSING_TIMEOUT'
    );
  }

  /**
   * Retry wrapper for operations that may fail
   */
  private static async withRetry<T>(
    operation: () => Promise<T>,
    options: { maxRetries: number; retryDelay: number; retryable?: (error: any) => boolean }
  ): Promise<T> {
    let lastError: Error;

    for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error as Error;
        
        // Don't retry if not retryable
        if (error instanceof UploadError && !error.retryable) {
          throw error;
        }

        // Don't retry on last attempt
        if (attempt === options.maxRetries) {
          break;
        }

        // Custom retryable check
        if (options.retryable && !options.retryable(error)) {
          throw error;
        }

        console.warn(`Attempt ${attempt + 1} failed, retrying in ${options.retryDelay}ms:`, error);
        await new Promise(resolve => setTimeout(resolve, options.retryDelay * Math.pow(2, attempt)));
      }
    }

    throw lastError!;
  }

  /**
   * Complete upload flow: validate, get URL, upload, and optionally poll for processing
   */
  static async uploadReceipt(
    file: File,
    options: UploadOptions = {}
  ): Promise<UploadResult> {
    const opts = { ...this.DEFAULT_OPTIONS, ...options };
    const startTime = Date.now();

    try {
      // Step 1: Validate file
      // Validating file
      this.validateFile(file);

      opts.onProgress({
        loaded: 0,
        total: file.size,
        percentage: 0,
        stage: 'preparing',
      });

      // Step 2: Get presigned URL with retry
      // Getting presigned URL
      const uploadData = await this.withRetry(
        () => this.getPresignedUrl(file, options),
        {
          maxRetries: opts.maxRetries,
          retryDelay: opts.retryDelay,
        }
      );

      // Presigned URL obtained successfully

      // Step 3: Upload to S3 with retry
      console.log('📤 Uploading to S3...');
      await this.withRetry(
        () => this.uploadToS3(file, uploadData, opts.onProgress),
        {
          maxRetries: opts.maxRetries,
          retryDelay: opts.retryDelay,
        }
      );

      const uploadTime = Date.now() - startTime;
      console.log(`✅ Upload completed in ${uploadTime}ms`);

      opts.onProgress({
        loaded: file.size,
        total: file.size,
        percentage: 100,
        stage: 'completed',
      });

      // Return basic result - caller can choose to poll separately
      return {
        receiptId: uploadData.receiptId,
        status: 'uploaded',
        uploadTime,
      };

    } catch (error) {
      console.error('❌ Upload failed:', error);
      
      opts.onProgress({
        loaded: 0,
        total: file.size,
        percentage: 0,
        stage: 'failed',
      });

      throw error;
    }
  }

  /**
   * Complete upload and processing flow
   */
  static async uploadAndProcess(
    file: File,
    options: UploadOptions = {}
  ): Promise<UploadResult> {
    const uploadResult = await this.uploadReceipt(file, options);
    
    try {
      // Poll for processing completion
      const finalStatus = await this.pollProcessingStatus(uploadResult.receiptId, options);
      
      return {
        ...uploadResult,
        status: finalStatus.status,
        extractedData: finalStatus.extractedData,
        processingTime: Date.now() - Date.now(), // This would need to be calculated properly
      };
    } catch (error) {
      if (error instanceof ProcessingError) {
        return {
          ...uploadResult,
          status: 'failed',
        };
      }
      throw error;
    }
  }
}