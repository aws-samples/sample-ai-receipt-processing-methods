// Error handling for Lambda functions
// Provides error classification, consistent responses, and retry logic

// Error classifications
const ERROR_TYPES = {
    VALIDATION: 'VALIDATION_ERROR',
    AUTHENTICATION: 'AUTHENTICATION_ERROR',
    AUTHORIZATION: 'AUTHORIZATION_ERROR',
    NOT_FOUND: 'NOT_FOUND_ERROR',
    CONFLICT: 'CONFLICT_ERROR',
    RATE_LIMIT: 'RATE_LIMIT_ERROR',
    EXTERNAL_SERVICE: 'EXTERNAL_SERVICE_ERROR',
    INTERNAL: 'INTERNAL_ERROR',
    TIMEOUT: 'TIMEOUT_ERROR',
    NETWORK: 'NETWORK_ERROR',
    INVALID_ACTION: 'INVALID_ACTION'
};

// HTTP status code mappings
const STATUS_CODE_MAP = {
    [ERROR_TYPES.VALIDATION]: 400,
    [ERROR_TYPES.AUTHENTICATION]: 401,
    [ERROR_TYPES.AUTHORIZATION]: 403,
    [ERROR_TYPES.NOT_FOUND]: 404,
    [ERROR_TYPES.CONFLICT]: 409,
    [ERROR_TYPES.RATE_LIMIT]: 429,
    [ERROR_TYPES.EXTERNAL_SERVICE]: 502,
    [ERROR_TYPES.TIMEOUT]: 504,
    [ERROR_TYPES.NETWORK]: 503,
    [ERROR_TYPES.INTERNAL]: 500,
    [ERROR_TYPES.INVALID_ACTION]: 400
};

// Retryable error types
const RETRYABLE_ERRORS = new Set([
    ERROR_TYPES.RATE_LIMIT,
    ERROR_TYPES.EXTERNAL_SERVICE,
    ERROR_TYPES.TIMEOUT,
    ERROR_TYPES.NETWORK
]);

class ApplicationError extends Error {
    constructor(type, message, details = {}, cause = null) {
        super(message);
        this.name = 'ApplicationError';
        this.type = type;
        this.details = details;
        this.cause = cause;
        this.statusCode = STATUS_CODE_MAP[type] || 500;
        this.isRetryable = RETRYABLE_ERRORS.has(type);
        this.timestamp = new Date().toISOString();
        
        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, ApplicationError);
        }
    }

    toJSON() {
        return {
            type: this.type,
            message: this.message,
            details: this.details,
            statusCode: this.statusCode,
            isRetryable: this.isRetryable,
            timestamp: this.timestamp,
            ...(this.cause && { cause: this.cause.message })
        };
    }
}

class ErrorHandler {
    constructor(context = {}) {
        this.context = context;
    }

    // Classify unknown errors
    classifyError(error) {
        if (error instanceof ApplicationError) {
            return error;
        }

        // Network errors
        if (error.code === 'ECONNRESET' || error.code === 'ENOTFOUND' || error.code === 'ETIMEDOUT' || 
            error.code === 'ECONNREFUSED' || error.code === 'ENETUNREACH' || error.code === 'EHOSTUNREACH' || 
            error.message?.includes('network')) {
            return new ApplicationError(ERROR_TYPES.NETWORK, error.message, { networkCode: error.code }, error);
        }

        // AWS SDK errors
        if (error.code) {
            switch (error.code) {
                case 'ValidationException':
                case 'InvalidParameterException':
                    return new ApplicationError(ERROR_TYPES.VALIDATION, error.message, { awsCode: error.code }, error);
                
                case 'UnauthorizedOperation':
                case 'AccessDenied':
                    return new ApplicationError(ERROR_TYPES.AUTHORIZATION, error.message, { awsCode: error.code }, error);
                
                case 'ResourceNotFoundException':
                case 'NoSuchKey':
                    return new ApplicationError(ERROR_TYPES.NOT_FOUND, error.message, { awsCode: error.code }, error);
                
                case 'ConditionalCheckFailedException':
                    return new ApplicationError(ERROR_TYPES.CONFLICT, error.message, { awsCode: error.code }, error);
                
                case 'ThrottlingException':
                case 'ProvisionedThroughputExceededException':
                    return new ApplicationError(ERROR_TYPES.RATE_LIMIT, error.message, { awsCode: error.code }, error);
                
                case 'ServiceUnavailable':
                case 'InternalServerError':
                    return new ApplicationError(ERROR_TYPES.EXTERNAL_SERVICE, error.message, { awsCode: error.code }, error);
                
                case 'TimeoutError':
                    return new ApplicationError(ERROR_TYPES.TIMEOUT, error.message, { awsCode: error.code }, error);
                
                default:
                    return new ApplicationError(ERROR_TYPES.EXTERNAL_SERVICE, error.message, { awsCode: error.code }, error);
            }
        }

        // Timeout errors
        if (error.message && error.message.toLowerCase().includes('timeout')) {
            return new ApplicationError(ERROR_TYPES.TIMEOUT, error.message, {}, error);
        }

        // Default to internal error
        return new ApplicationError(ERROR_TYPES.INTERNAL, error.message || 'An unexpected error occurred', {}, error);
    }

    // Handle and log errors
    handleError(error, operation = 'unknown') {
        const classifiedError = this.classifyError(error);
        
        // Log error with appropriate level
        if (classifiedError.statusCode >= 500) {
            console.error(`Error in ${operation}`, {
                operation,
                errorType: classifiedError.type,
                statusCode: classifiedError.statusCode,
                message: classifiedError.message,
                details: classifiedError.details
            });
        } else {
            console.warn(`Client error in ${operation}`, {
                operation,
                errorType: classifiedError.type,
                statusCode: classifiedError.statusCode,
                message: classifiedError.message
            });
        }

        return classifiedError;
    }

    // Create standardized error response
    createErrorResponse(error, requestId = null) {
        const classifiedError = this.classifyError(error);
        
        return {
            statusCode: classifiedError.statusCode,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
                'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
                'X-Request-ID': requestId || this.context.requestId
            },
            body: JSON.stringify({
                error: {
                    code: classifiedError.type,
                    message: classifiedError.message,
                    timestamp: classifiedError.timestamp,
                    requestId: requestId || this.context.requestId,
                    ...(classifiedError.statusCode < 500 && { details: classifiedError.details })
                }
            })
        };
    }
}

// Retry utility with exponential backoff
class RetryHandler {
    constructor(options = {}) {
        this.maxRetries = options.maxRetries || 3;
        this.baseDelay = options.baseDelay || 1000;
        this.maxDelay = options.maxDelay || 30000;
        this.backoffMultiplier = options.backoffMultiplier || 2;
    }

    async executeWithRetry(operation, operationName = 'operation') {
        let lastError;
        
        for (let attempt = 1; attempt <= this.maxRetries + 1; attempt++) {
            try {
                const result = await operation();
                
                if (attempt > 1) {
                    console.log(`${operationName} succeeded after ${attempt - 1} retries`);
                }
                
                return result;
                
            } catch (error) {
                lastError = error;
                const errorHandler = new ErrorHandler();
                const classifiedError = errorHandler.classifyError(error);
                
                // Don't retry non-retryable errors
                if (!classifiedError.isRetryable || attempt > this.maxRetries) {
                    if (attempt > this.maxRetries) {
                        console.error(`${operationName} failed after ${this.maxRetries} retries`);
                    }
                    throw error;
                }

                const delay = this.calculateDelay(attempt - 1);
                console.warn(`${operationName} failed, retrying in ${delay}ms (attempt ${attempt})`);

                await this.sleep(delay);
            }
        }
        
        throw lastError;
    }

    calculateDelay(attempt) {
        let delay = this.baseDelay * Math.pow(this.backoffMultiplier, attempt);
        return Math.min(delay, this.maxDelay);
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

module.exports = {
    ApplicationError,
    ErrorHandler,
    RetryHandler,
    ERROR_TYPES
};
