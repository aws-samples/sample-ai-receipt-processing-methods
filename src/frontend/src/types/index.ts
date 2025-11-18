// User types
export interface User {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'employee' | 'admin';
  organizationId: string;
  managerId?: string;
  createdAt: string;
  updatedAt: string;
  isActive: boolean;
}

// Receipt types
export interface Receipt {
  receiptId: string;
  userId: string;
  imageUrl: string;
  optimizedImageUrl?: string;
  originalFilename: string;
  contentType: string;
  fileSize?: number;
  uploadedAt: string;
  processedAt?: string;
  textractJobId?: string;
  extractedData?: ExtractedData;
  status: 'uploaded' | 'processing' | 'processed' | 'failed';
  errorMessage?: string;
  s3Key: string;
  optimizedS3Key?: string;
}

export interface ExtractedData {
  vendorName?: string;
  vendorAddress?: string;
  receiptDate?: string;
  totalAmount?: number;
  taxAmount?: number;
  subtotalAmount?: number;
  currency?: string;
  lineItems?: LineItem[];
  paymentMethod?: string;
  confidence: number;
  extractionQuality?: 'high' | 'medium' | 'low';
  processingMetadata?: {
    fileType: string;
    processingTime: number;
    fieldsExtracted: number;
    textractJobId?: string;
  };
}

export interface LineItem {
  description: string;
  quantity?: number;
  unitPrice?: number;
  totalPrice: number;
}

// Expense types
export interface OCRMetadata {
  method: string;
  model?: string;
  processingTime: number;
  confidence: number;
  rawDetectedFields: {
    fieldsWeUse: Record<string, any>;
    otherDetectedFields: Record<string, any>;
  };
  parsedData: Record<string, any>;
  timestamp: string;
}

export interface Expense {
  expenseId: string;
  userId: string;
  receiptId?: string;
  title: string;
  description?: string;
  amount: number;
  currency: string;
  category: ExpenseCategory;
  expenseDate: string;
  merchantName?: string;
  paymentMethod?: string;
  projectId?: string;
  status: ExpenseStatus;
  submittedAt?: string;
  createdAt: string;
  updatedAt: string;
  ocrMethod?: string; // Display name for UI
  ocrMethodCode?: string; // Original code for processing
  llmModel?: string; // Display name for UI
  llmModelCode?: string; // Original code for processing
  ocrMetadata?: OCRMetadata; // OCR processing metadata for display
}

export type ExpenseStatus = 
  | 'submitted' 
  | 'processed';

export type ExpenseCategory = 
  | 'meals' 
  | 'travel' 
  | 'accommodation' 
  | 'other';



// API response types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

// Form types
export interface ExpenseFormData {
  title: string;
  amount: number;
  currency: string;
  category: ExpenseCategory;
  date: string;
  merchantName: string;
  description: string;
  paymentMethod: string;
}

// Report types
export interface ReportData {
  totalExpenses: number;
  totalCount: number;
  categoryBreakdown: CategoryBreakdown[];
  monthlyTrend: MonthlyTrend[];
  recentExpenses: Expense[];
}

export interface CategoryBreakdown {
  category: ExpenseCategory;
  amount: number;
  count: number;
}

export interface MonthlyTrend {
  month: string;
  amount: number;
}

// Navigation types
export interface NavItem {
  path: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
}

// S3 Upload types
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
  extractedData?: ExtractedData;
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
}

export interface UploadResult {
  receiptId: string;
  status: 'uploaded' | 'processing' | 'processed' | 'failed';
  extractedData?: ExtractedData;
  uploadTime: number;
  processingTime?: number;
}