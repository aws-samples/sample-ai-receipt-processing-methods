// Input Validation and Sanitization Utilities
// Minimal validation functions used by Lambda functions

const validator = require('validator');

// Security constants
const SECURITY_LIMITS = {
  MAX_STRING_LENGTH: 10000,
};

// Common validation patterns
const VALIDATION_PATTERNS = {
  UUID: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
};

/**
 * Sanitizes a string by removing potentially dangerous content
 * @param {string} input - Input string to sanitize
 * @param {Object} options - Sanitization options
 * @returns {string} Sanitized string
 */
function sanitizeString(input, options = {}) {
  if (typeof input !== 'string') {
    return '';
  }

  const {
    maxLength = SECURITY_LIMITS.MAX_STRING_LENGTH,
    allowHtml = false,
    trim = true,
    removeControlChars = true,
  } = options;

  let sanitized = input;

  // Trim whitespace if requested
  if (trim) {
    sanitized = sanitized.trim();
  }

  // Remove control characters
  if (removeControlChars) {
    sanitized = sanitized.replace(/[\x00-\x1F\x7F-\x9F]/g, '');
  }

  // Escape HTML entities (simplified - no DOMPurify needed)
  if (!allowHtml) {
    sanitized = validator.escape(sanitized);
  }

  // Truncate to maximum length
  if (sanitized.length > maxLength) {
    sanitized = sanitized.substring(0, maxLength);
  }

  return sanitized;
}

/**
 * Validates and sanitizes a UUID
 * @param {string} uuid - UUID to validate
 * @returns {Object} Validation result
 */
function validateUUID(uuid) {
  const result = {
    isValid: false,
    sanitized: '',
    errors: [],
  };

  if (uuid === null || uuid === undefined || typeof uuid !== 'string') {
    result.errors.push('UUID is required and must be a string');
    return result;
  }

  if (uuid.trim().length === 0) {
    result.errors.push('UUID cannot be empty');
    return result;
  }

  // Check length before sanitization to catch overly long UUIDs
  if (uuid.trim().length !== 36) {
    result.errors.push('Invalid UUID format');
    return result;
  }

  const sanitized = sanitizeString(uuid, { maxLength: 36, trim: true });
  result.sanitized = sanitized.toLowerCase();

  if (!VALIDATION_PATTERNS.UUID.test(result.sanitized)) {
    result.errors.push('Invalid UUID format');
    return result;
  }

  result.isValid = true;
  return result;
}

module.exports = {
  SECURITY_LIMITS,
  VALIDATION_PATTERNS,
  sanitizeString,
  validateUUID,
};
