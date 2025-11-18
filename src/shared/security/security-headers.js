// Security Headers Middleware
// Provides comprehensive security headers for all API responses

/**
 * Security headers configuration based on OWASP recommendations
 */
const SECURITY_HEADERS = {
  // CORS headers
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Amz-Date, X-Api-Key, X-Requested-With',
  'Access-Control-Allow-Credentials': 'true',
  
  // Prevent MIME type sniffing
  'X-Content-Type-Options': 'nosniff',
  
  // Enable XSS protection
  'X-XSS-Protection': '1; mode=block',
  
  // Prevent clickjacking
  'X-Frame-Options': 'DENY',
  
  // Referrer policy for privacy
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  
  // Permissions policy (formerly Feature Policy)
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  
  // Strict Transport Security (HTTPS enforcement)
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  
  // Content Security Policy
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://cognito-idp.*.amazonaws.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self' https://*.amazonaws.com https://cognito-idp.*.amazonaws.com",
    "media-src 'none'",
    "object-src 'none'",
    "child-src 'none'",
    "worker-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    "manifest-src 'self'"
  ].join('; '),
  
  // Cache control for sensitive data
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  'Pragma': 'no-cache',
  'Expires': '0',
};

/**
 * Environment-specific security headers
 */
const ENVIRONMENT_HEADERS = {
  development: {
    // More permissive CSP for development
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' http://localhost:* https://cognito-idp.*.amazonaws.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https: http:",
      "font-src 'self'",
      "connect-src 'self' http://localhost:* https://*.amazonaws.com https://cognito-idp.*.amazonaws.com",
      "media-src 'none'",
      "object-src 'none'",
      "child-src 'none'",
      "worker-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "base-uri 'self'",
      "manifest-src 'self'"
    ].join('; '),
  },
  
  staging: {
    // Staging-specific headers (same as production but with staging domains)
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://staging.expenses.company.com https://cognito-idp.*.amazonaws.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self'",
      "connect-src 'self' https://*.amazonaws.com https://cognito-idp.*.amazonaws.com",
      "media-src 'none'",
      "object-src 'none'",
      "child-src 'none'",
      "worker-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "base-uri 'self'",
      "manifest-src 'self'"
    ].join('; '),
  },
  
  production: {
    // Production headers with strictest security
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' https://expenses.company.com https://cognito-idp.*.amazonaws.com",
      "style-src 'self'",
      "img-src 'self' data: https:",
      "font-src 'self'",
      "connect-src 'self' https://*.amazonaws.com https://cognito-idp.*.amazonaws.com",
      "media-src 'none'",
      "object-src 'none'",
      "child-src 'none'",
      "worker-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "base-uri 'self'",
      "manifest-src 'self'"
    ].join('; '),
  },
};

/**
 * CORS headers configuration
 */
const CORS_HEADERS = {
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Amz-Date, X-Api-Key, X-Amz-Security-Token, X-Requested-With',
  'Access-Control-Max-Age': '86400', // 24 hours
  'Access-Control-Allow-Credentials': 'true',
};

/**
 * Gets security headers for the specified environment
 * @param {string} environment - Environment name (development, staging, production)
 * @param {string} origin - Request origin for CORS
 * @returns {Object} Security headers object
 */
function getSecurityHeaders(environment = 'production', origin = null) {
  const headers = { ...SECURITY_HEADERS };
  
  // Apply environment-specific headers
  if (ENVIRONMENT_HEADERS[environment]) {
    Object.assign(headers, ENVIRONMENT_HEADERS[environment]);
  }
  
  // Add CORS headers
  Object.assign(headers, CORS_HEADERS);
  
  // Set appropriate CORS origin
  if (origin && isAllowedOrigin(origin, environment)) {
    headers['Access-Control-Allow-Origin'] = origin;
  } else {
    headers['Access-Control-Allow-Origin'] = getAllowedOrigins(environment)[0] || '*';
  }
  
  return headers;
}

/**
 * Gets allowed origins for the specified environment
 * @param {string} environment - Environment name
 * @returns {Array} Array of allowed origins
 */
function getAllowedOrigins(environment) {
  const origins = {
    development: [
      'https://dtqn8bmfqj5g6.cloudfront.net', // Your CloudFront distribution
      'http://localhost:3000',
      'https://localhost:3000',
      'http://127.0.0.1:3000',
      'https://127.0.0.1:3000',
    ],
    staging: [
      'https://dtqn8bmfqj5g6.cloudfront.net', // Same CloudFront for staging
      'https://staging.expenses.company.com',
    ],
    production: [
      'https://dtqn8bmfqj5g6.cloudfront.net', // Your CloudFront distribution for production
      'https://expenses.company.com', // Future custom domain if needed
    ],
  };
  
  return origins[environment] || ['*'];
}

/**
 * Checks if an origin is allowed for the specified environment
 * @param {string} origin - Origin to check
 * @param {string} environment - Environment name
 * @returns {boolean} True if origin is allowed
 */
function isAllowedOrigin(origin, environment) {
  const allowedOrigins = getAllowedOrigins(environment);
  return allowedOrigins.includes('*') || allowedOrigins.includes(origin);
}

/**
 * Creates a Lambda response with security headers
 * @param {number} statusCode - HTTP status code
 * @param {Object} body - Response body
 * @param {Object} options - Additional options
 * @returns {Object} Lambda response object
 */
function createSecureResponse(statusCode, body, options = {}) {
  const {
    environment = process.env.ENVIRONMENT || 'production',
    origin = null,
    additionalHeaders = {},
    contentType = 'application/json',
  } = options;
  
  const securityHeaders = getSecurityHeaders(environment, origin);
  
  // Merge with additional headers
  const headers = {
    ...securityHeaders,
    ...additionalHeaders,
    'Content-Type': contentType,
  };
  
  // Ensure body is properly formatted
  let responseBody;
  if (typeof body === 'string') {
    responseBody = body;
  } else {
    responseBody = JSON.stringify(body);
  }
  
  return {
    statusCode,
    headers,
    body: responseBody,
  };
}

/**
 * Creates an error response with security headers
 * @param {number} statusCode - HTTP status code
 * @param {string} errorCode - Error code
 * @param {string} message - Error message
 * @param {Object} options - Additional options
 * @returns {Object} Lambda response object
 */
function createSecureErrorResponse(statusCode, errorCode, message, options = {}) {
  const {
    details = null,
    requestId = null,
    environment = process.env.ENVIRONMENT || 'production',
    origin = null,
  } = options;
  
  const errorBody = {
    error: {
      code: errorCode,
      message,
      ...(details && { details }),
      ...(requestId && { requestId }),
      timestamp: new Date().toISOString(),
    },
  };
  
  return createSecureResponse(statusCode, errorBody, { environment, origin });
}

/**
 * Middleware function to add security headers to Lambda responses
 * @param {Function} handler - Original Lambda handler
 * @returns {Function} Wrapped handler with security headers
 */
function withSecurityHeaders(handler) {
  return async (event, context) => {
    try {
      // Call the original handler
      const response = await handler(event, context);
      
      // If response already has headers, merge with security headers
      if (response && typeof response === 'object' && response.statusCode) {
        const environment = process.env.ENVIRONMENT || 'production';
        const origin = event.headers?.origin || event.headers?.Origin;
        const securityHeaders = getSecurityHeaders(environment, origin);
        
        return {
          ...response,
          headers: {
            ...securityHeaders,
            ...response.headers,
          },
        };
      }
      
      return response;
    } catch (error) {
      console.error('Error in security headers middleware:', error);
      
      // Return secure error response
      return createSecureErrorResponse(
        500,
        'INTERNAL_ERROR',
        'An internal error occurred',
        {
          requestId: context?.awsRequestId || 'test-request-id',
          environment: process.env.ENVIRONMENT || 'production',
          origin: event.headers?.origin || event.headers?.Origin,
        }
      );
    }
  };
}

/**
 * Validates request headers for security threats
 * @param {Object} headers - Request headers
 * @returns {Object} Validation result
 */
function validateRequestHeaders(headers) {
  const result = {
    isValid: true,
    threats: [],
    warnings: [],
  };
  
  if (!headers || typeof headers !== 'object') {
    result.isValid = false;
    result.threats.push('Missing or invalid headers');
    return result;
  }
  
  // Check for suspicious headers
  const suspiciousHeaders = [
    'x-forwarded-for',
    'x-real-ip',
    'x-originating-ip',
    'x-remote-ip',
    'x-client-ip',
  ];
  
  for (const header of suspiciousHeaders) {
    if (headers[header]) {
      // Log for monitoring but don't block
      result.warnings.push(`Suspicious header detected: ${header}`);
    }
  }
  
  // Check User-Agent
  if (!headers['user-agent'] && !headers['User-Agent']) {
    result.warnings.push('Missing User-Agent header');
  }
  
  // Check for overly long headers (potential DoS)
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value === 'string' && value.length > 8192) {
      result.isValid = false;
      result.threats.push(`Header ${key} exceeds maximum length`);
    }
  }
  
  // Check for null bytes in headers
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value === 'string' && value.includes('\0')) {
      result.isValid = false;
      result.threats.push(`Header ${key} contains null bytes`);
    }
  }
  
  return result;
}

/**
 * Rate limiting helper (basic implementation)
 * @param {string} identifier - Client identifier (IP, user ID, etc.)
 * @param {Object} limits - Rate limit configuration
 * @returns {Object} Rate limit result
 */
function checkRateLimit(identifier, limits = {}) {
  const {
    windowMs = 60000, // 1 minute
    maxRequests = 100,
  } = limits;
  
  // This is a basic implementation - in production, use Redis or DynamoDB
  // for distributed rate limiting
  const now = Date.now();
  const windowStart = now - windowMs;
  
  // In a real implementation, you would store and retrieve this data
  // from a persistent store like Redis or DynamoDB
  const requestCount = 1; // Placeholder
  
  return {
    allowed: requestCount <= maxRequests,
    remaining: Math.max(0, maxRequests - requestCount),
    resetTime: windowStart + windowMs,
  };
}

module.exports = {
  SECURITY_HEADERS,
  ENVIRONMENT_HEADERS,
  CORS_HEADERS,
  getSecurityHeaders,
  getAllowedOrigins,
  isAllowedOrigin,
  createSecureResponse,
  createSecureErrorResponse,
  withSecurityHeaders,
  validateRequestHeaders,
  checkRateLimit,
};