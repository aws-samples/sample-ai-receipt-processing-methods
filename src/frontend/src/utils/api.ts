import axios, { AxiosRequestConfig, AxiosError } from 'axios';
import { ApiResponse, PaginatedResponse } from '../types';

// API Configuration interface
interface ApiConfig {
  baseURL: string;
  timeout: number;
}

// Get API configuration from window.AWS_CONFIG (set by config.js)
const getApiConfig = (): ApiConfig => {
  const awsConfig = (window as any).AWS_CONFIG;
  
  // Always use direct API Gateway URL (following reference guide pattern)
  if (!awsConfig?.apiUrl) {
    throw new Error('AWS_CONFIG.apiUrl is not configured. Ensure config.js is loaded.');
  }
  const apiUrl = awsConfig.apiUrl;
  
  return {
    baseURL: apiUrl,
    timeout: 30000,
  };
};

// Create axios instance
const apiClient = axios.create(getApiConfig());

// Token management - will be set by the auth context
let getAccessTokenFn: (() => string | null) | null = null;

// Function to set the token getter (called by auth context)
export const setTokenGetter = (tokenGetter: () => string | null) => {
  getAccessTokenFn = tokenGetter;
};

// Get fresh access token
const getAccessToken = (): string | null => {
  if (getAccessTokenFn) {
    const token = getAccessTokenFn();
    if (token) {
      // Access token obtained
      return token;
    }
  }
  console.warn('🔐 No access token available');
  return null;
};

// Add request interceptor for authentication
apiClient.interceptors.request.use(
  (config) => {
    // Getting authentication token for request
    
    // Get token synchronously
    const token = getAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
      // Authorization header set
    } else {
      console.warn('🔐 Request interceptor: No authentication token available for API request');
    }
    
    // Add common headers
    config.headers['Content-Type'] = config.headers['Content-Type'] || 'application/json';
    config.headers['X-Requested-With'] = 'XMLHttpRequest';
    
    // Request configured with authentication
    
    return config;
  },
  (error) => {
    console.error('🔐 Request interceptor error:', error);
    return Promise.reject(error);
  }
);

// Add response interceptor for error handling
apiClient.interceptors.response.use(
  (response) => {
    // API request completed successfully
    return response;
  },
  (error: AxiosError) => {
    // API request failed
    
    // Log response details for debugging
    if (error.response) {
      console.error('🔐 Error response details:', {
        status: error.response.status,
        statusText: error.response.statusText,
        headers: error.response.headers,
        data: error.response.data,
      });
    } else if (error.request) {
      console.error('🔐 No response received:', error.request);
    } else {
      console.error('🔐 Request setup error:', error.message);
    }
    
    // For 401 errors, let the auth context handle the redirect
    if (error.response?.status === 401) {
      console.log('🔐 401 error detected - checking if CORS headers are present');
      console.log('🔐 Response headers on 401:', error.response.headers);
    }
    
    return Promise.reject(error);
  }
);

// Enhanced error interface
interface ApiError {
  code: string;
  message: string;
  details?: any;
  retryable: boolean;
}

// Helper function to create query strings safely
const createQueryString = (params?: Record<string, any>): string => {
  if (!params) return '';
  
  const cleanParams: Record<string, string> = {};
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      cleanParams[key] = String(value);
    }
  });
  
  return Object.keys(cleanParams).length > 0 
    ? `?${new URLSearchParams(cleanParams).toString()}` 
    : '';
};

// Enhanced API response interface
interface EnhancedApiResponse<T> {
  success: boolean;
  data?: T;
  error?: ApiError;
  message?: string;
  requestId?: string;
  responseTime?: number;
  cached?: boolean;
}

// Simple in-memory cache for GET requests
const apiCache = new Map<string, { data: any; timestamp: number; ttl: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes default TTL

// Generic API request wrapper with enhanced error handling and caching
async function apiRequest<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  data?: any,
  config?: AxiosRequestConfig & { cache?: boolean; cacheTTL?: number }
): Promise<EnhancedApiResponse<T>> {
  const startTime = performance.now();
  const cacheKey = `${method}:${path}:${JSON.stringify(data || {})}`;
  
  // Check cache for GET requests
  if (method === 'GET' && config?.cache !== false) {
    const cached = apiCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < cached.ttl) {
      // Cache hit for API request
      return {
        success: true,
        data: cached.data,
        cached: true
      };
    }
  }

  try {
    // Making API request
    
    const response = await apiClient.request({
      method,
      url: path,
      data,
      ...config,
    });
    
    const endTime = performance.now();
    const responseTime = endTime - startTime;
    
    if (process.env.NODE_ENV === 'development') {
      // API request successful
    }
    
    // Cache successful GET requests
    if (method === 'GET' && response.status === 200 && config?.cache !== false) {
      apiCache.set(cacheKey, {
        data: response.data,
        timestamp: Date.now(),
        ttl: config?.cacheTTL || CACHE_TTL
      });
      
      // Clean up old cache entries periodically
      if (apiCache.size > 100) {
        const now = Date.now();
        for (const [key, value] of apiCache.entries()) {
          if (now - value.timestamp > value.ttl) {
            apiCache.delete(key);
          }
        }
      }
    }
    
    // Log slow requests
    if (responseTime > 3000) {
      console.warn(`🐌 Slow API request: ${method} ${path} took ${responseTime.toFixed(2)}ms`);
    }
    
    return {
      success: true,
      data: response.data,
      requestId: response.headers['x-request-id'] || response.headers['x-amzn-requestid'],
      responseTime
    };
  } catch (error: any) {
    const endTime = performance.now();
    const responseTime = endTime - startTime;
    
    console.error(`❌ API ${method} ${path} error (${responseTime.toFixed(2)}ms):`, error);
    
    // Extract error information
    const errorResponse = error.response?.data;
    const statusCode = error.response?.status;
    const errorMessage = errorResponse?.message || error.message || 'An error occurred';
    
    // Determine if error is retryable
    const retryable = statusCode >= 500 || statusCode === 429 || error.code === 'NETWORK_ERROR';
    
    const apiError: ApiError = {
      code: errorResponse?.code || error.code || `HTTP_${statusCode}`,
      message: errorMessage,
      details: errorResponse?.details || error.response?.data,
      retryable,
    };
    
    return {
      success: false,
      error: apiError,
      requestId: error.response?.headers['x-request-id'] || error.response?.headers['x-amzn-requestid'],
      responseTime
    };
  }
}

// Receipt API - connects to receipt-processing Lambda
export const receiptApi = {
  
  get: async (receiptId: string) => {
    return apiRequest('GET', `/receipts/${receiptId}`);
  },
  
  getProcessingStatus: async (receiptId: string) => {
    // Try with Authorization header first, but also include token as query param as fallback
    const token = getAccessToken();
    const queryParam = token ? `?token=${encodeURIComponent(token)}` : '';
    return apiRequest('GET', `/receipts/${receiptId}/status${queryParam}`, undefined, { cache: false });
  },
};

// Expense API - connects to expense-management Lambda
export const expenseApi = {
  create: async (expenseData: any) => {
    return apiRequest('POST', '/expenses', {
      ...expenseData,
      // Allow status to be set by caller, default to submitted
      status: expenseData.status || 'submitted',
    });
  },
  
  list: async (params?: {
    page?: number;
    pageSize?: number;
    status?: string;
    category?: string;
    startDate?: string;
    endDate?: string;
    userId?: string;
  }) => {
    const queryString = createQueryString(params);
    
    return apiRequest<PaginatedResponse<any>>('GET', `/expenses${queryString}`);
  },
  
  get: async (expenseId: string) => {
    return apiRequest('GET', `/expenses/${expenseId}`);
  },
  
  update: async (expenseId: string, data: any) => {
    return apiRequest('PUT', `/expenses/${expenseId}`, data);
  },
  
  delete: async (expenseId: string) => {
    return apiRequest('DELETE', `/expenses/${expenseId}`);
  },
  
  // Get expenses by status for current user
  getByStatus: async (status: string) => {
    return apiRequest<PaginatedResponse<any>>('GET', `/expenses?status=${status}`);
  },
  
  // Get user's expense summary
  getSummary: async (startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    
    const queryString = params.toString() ? `?${params.toString()}` : '';
    return apiRequest('GET', `/expenses/summary${queryString}`);
  },
};

// User API - connects to user-management Lambda
export const userApi = {
  getProfile: async () => {
    return apiRequest('GET', '/users/profile');
  },
  
  updateProfile: async (profileData: any) => {
    return apiRequest('PUT', '/users/profile', profileData);
  },
  
  getUserExpenses: async (userId: string, params?: any) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params || {}).filter(([_, value]) => value !== undefined)
    ) as Record<string, string>;
    
    const queryString = Object.keys(cleanParams).length > 0 
      ? `?${new URLSearchParams(cleanParams).toString()}` 
      : '';
    
    return apiRequest('GET', `/users/${userId}/expenses${queryString}`);
  },
  
  // Get current user's expenses (convenience method)
  getMyExpenses: async (params?: any) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params || {}).filter(([_, value]) => value !== undefined)
    ) as Record<string, string>;
    
    const queryString = Object.keys(cleanParams).length > 0 
      ? `?${new URLSearchParams(cleanParams).toString()}` 
      : '';
    
    return apiRequest('GET', `/users/me/expenses${queryString}`);
  },
  
  // Create or update user profile (for first-time setup)
  createProfile: async (profileData: any) => {
    return apiRequest('POST', '/users/profile', profileData);
  },
  

};


// Health check API
export const healthApi = {
  check: async () => {
    return apiRequest('GET', '/health');
  },
  
  checkAuth: async () => {
    return apiRequest('GET', '/health/auth');
  },
};

// Initialize API client when module loads
const initializeApiClient = async () => {
  try {
    // Initializing API client
    
    // Wait for AWS config to load
    if (typeof window !== 'undefined' && (window as any).loadAWSConfig) {
      console.log('⏳ Loading AWS config...');
      await (window as any).loadAWSConfig();
    }
    
    // Update axios base URL with loaded config
    const config = getApiConfig();
    apiClient.defaults.baseURL = config.baseURL;
    
    // API client initialized successfully
    
  } catch (error) {
    console.error('❌ Failed to initialize API client:', error);
  }
};

// Initialize when module loads
if (typeof window !== 'undefined') {
  initializeApiClient();
}

// Export the initialized client for advanced usage
export { apiClient };

// Utility functions for API usage
export const apiUtils = {
  // Check if API is available
  isApiAvailable: async (): Promise<boolean> => {
    try {
      const response = await healthApi.check();
      return response.success;
    } catch (error) {
      console.error('🌐 API availability check failed:', error);
      return false;
    }
  },
  
  // Get current API base URL
  getBaseUrl: (): string => {
    return apiClient.defaults.baseURL || '';
  },
  
  // Retry a failed API call
  retryApiCall: async <T>(
    apiCall: () => Promise<EnhancedApiResponse<T>>,
    maxRetries: number = 3,
    delay: number = 1000
  ): Promise<EnhancedApiResponse<T>> => {
    let lastError: EnhancedApiResponse<T>;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const result = await apiCall();
        
        if (result.success || !result.error?.retryable) {
          return result;
        }
        
        lastError = result;
        
        if (attempt < maxRetries) {
          // Retrying API call
          await new Promise(resolve => setTimeout(resolve, delay));
          delay *= 2; // Exponential backoff
        }
      } catch (error) {
        lastError = {
          success: false,
          error: {
            code: 'RETRY_ERROR',
            message: 'Retry attempt failed',
            details: error,
            retryable: false,
          },
        };
      }
    }
    
    return lastError!;
  },
  
  // Format error message for user display
  formatErrorMessage: (error: ApiError): string => {
    switch (error.code) {
      case 'NETWORK_ERROR':
        return 'Network connection failed. Please check your internet connection.';
      case 'HTTP_401':
        return 'Authentication failed. Please sign in again.';
      case 'HTTP_403':
        return 'You do not have permission to perform this action.';
      case 'HTTP_404':
        return 'The requested resource was not found.';
      case 'HTTP_429':
        return 'Too many requests. Please try again later.';
      case 'HTTP_500':
      case 'HTTP_502':
      case 'HTTP_503':
        return 'Server error. Please try again later.';
      default:
        return error.message || 'An unexpected error occurred.';
    }
  },
};

// Export default API object for convenience
export default {
  receipt: receiptApi,
  expense: expenseApi,
  user: userApi,
  health: healthApi,
  utils: apiUtils,
};