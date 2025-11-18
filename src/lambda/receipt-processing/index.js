// Receipt Processing Lambda Function
// Handles receipt CRUD operations and manual processing triggers

const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand, DeleteCommand, QueryCommand, ScanCommand } = require('@aws-sdk/lib-dynamodb');
const { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { TextractClient, AnalyzeDocumentCommand } = require('@aws-sdk/client-textract');
const { v4: uuidv4 } = require('uuid');

// Import error handling utilities
const { ErrorHandler, RetryHandler, ERROR_TYPES, ApplicationError } = require('./shared/monitoring/error-handler');

// Helper functions to convert codes to display names
function getOcrMethodDisplayName(ocrMethod) {
    switch (ocrMethod) {
        case 'textract-expense':
            return 'Amazon Textract (Expense Analysis)';
        case 'textract-document':
            return 'Amazon Textract (Document Analysis)';
        case 'bedrock-data-automation':
            return 'Amazon Bedrock Data Automation';
        case 'llm':
            return 'Large Language Model (LLM)';
        default:
            return 'AI-powered OCR technology';
    }
}

function getLlmModelDisplayName(llmModel) {
    if (!llmModel) return null;
    
    if (llmModel.includes('claude-opus-4-1')) {
        return 'Claude Opus 4.1';
    } else if (llmModel.includes('claude-3-7-sonnet')) {
        return 'Claude 3.7 Sonnet';
    } else if (llmModel.includes('claude-3-5-sonnet-20241022')) {
        return 'Claude 3.5 Sonnet v2';
    } else if (llmModel.includes('claude-3-5-sonnet-20240620')) {
        return 'Claude 3.5 Sonnet v1';
    } else if (llmModel.includes('claude-3-haiku')) {
        return 'Claude 3 Haiku';
    } else if (llmModel.includes('nova-premier')) {
        return 'Amazon Nova Premier';
    } else if (llmModel.includes('nova-pro')) {
        return 'Amazon Nova Pro';
    } else if (llmModel.includes('nova-lite')) {
        return 'Amazon Nova Lite';
    } else if (llmModel.includes('llama3-2-11b')) {
        return 'Llama 3.2 11B Vision';
    } else if (llmModel.includes('llama3-2-90b')) {
        return 'Llama 3.2 90B Vision';
    } else if (llmModel) {
        return `LLM (${llmModel.split('.')[1] || llmModel})`;
    } else {
        return 'Large Language Model';
    }
}

// Import security utilities
const {
  validateUUID,
  sanitizeString,
} = require('./shared/security/input-validation');

const {
  withSecurityHeaders,
  createSecureResponse,
  createSecureErrorResponse,
  validateRequestHeaders,
} = require('./shared/security/security-headers');




// AWS SDK v3 clients are initialized with region in the service initialization

// Lazy initialization for AWS services to support testing
let s3, dynamodb;

function initializeServices() {
    if (!s3) {
        const s3Client = new S3Client({ region: process.env.AWS_REGION });
        s3 = s3Client;
    }
    if (!dynamodb) {
        const ddbClient = new DynamoDBClient({ region: process.env.AWS_REGION });
        dynamodb = DynamoDBDocumentClient.from(ddbClient);
    }
}

// For testing - reset services
function resetServices() {
    s3 = null;
    dynamodb = null;
}

// Export for testing
exports.resetServices = resetServices;



// Environment variables
const RECEIPT_BUCKET_NAME = process.env.RECEIPT_BUCKET_NAME;
const RECEIPT_TABLE_NAME = process.env.RECEIPT_TABLE_NAME;
const REGION = process.env.REGION;

// Helper function to create standard error responses
function createErrorResponse(statusCode, errorCode, message, details = null) {
    return {
        statusCode,
        headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
        },
        body: JSON.stringify({
            error: {
                code: errorCode,
                message,
                ...(details && { details })
            },
        }),
    };
}

// Helper function to create success responses
function createSuccessResponse(data, statusCode = 200) {
    return {
        statusCode,
        headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
        },
        body: JSON.stringify(data),
    };
}

// Helper function to validate common request parameters
function validateRequest(event) {
    const { receiptId, requestContext } = event;
    const userId = requestContext?.identity?.cognitoIdentityId;
    
    if (!userId) {
        return { error: createErrorResponse(401, 'UNAUTHORIZED', 'User authentication required') };
    }
    
    if (!receiptId) {
        return { error: createErrorResponse(400, 'MISSING_RECEIPT_ID', 'Receipt ID is required') };
    }
    
    return { userId, receiptId };
}

// Helper function to get and validate receipt ownership
async function getReceiptWithValidation(receiptId, userId) {
    try {
        const result = await dynamodb.send(new GetCommand({
            TableName: RECEIPT_TABLE_NAME,
            Key: { receiptId },
        }));
        
        const receiptRecord = result.Item;
        
        if (!receiptRecord) {
            return { error: createErrorResponse(404, 'RECEIPT_NOT_FOUND', 'Receipt not found') };
        }
        
        if (receiptRecord.userId !== userId) {
            return { error: createErrorResponse(403, 'ACCESS_DENIED', 'Access denied to this receipt') };
        }
        
        return { receiptRecord };
    } catch (error) {
        console.error('Failed to retrieve receipt:', error);
        return { error: createErrorResponse(500, 'DATABASE_ERROR', 'Failed to retrieve receipt') };
    }
}

























// Main handler with enhanced monitoring and error handling
const mainHandler = async (event, context) => {
    // Initialize services if not already done
    initializeServices();
    
    const logger = createLogger(context);
    const errorHandler = new ErrorHandler(context);
    const metrics = new MetricsCollector(context);

    
    const startTime = Date.now();
    
    try {
        // API Gateway Cognito Authorizer validates the token
        // Extract user ID from authorizer context
        const userId = event.requestContext?.authorizer?.claims?.sub;
        
        if (!userId) {
            return {
                statusCode: 401,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                    'Access-Control-Allow-Credentials': 'true'
                },
                body: JSON.stringify({ error: 'Authorization required' })
            };
        }

        logger.info('Receipt processing request started', {
            action: event.action,
            userId: userId
        });

        // Validate request headers for security threats
        const headerValidation = validateRequestHeaders(event.headers || {});
        if (!headerValidation.isValid) {
            logger.securityEvent('HEADER_SECURITY_VIOLATION', 'HIGH', {
                threats: headerValidation.threats,
                userAgent: event.headers?.['User-Agent'],
                sourceIp: event.requestContext?.identity?.sourceIp
            });
            
            return errorHandler.createErrorResponse(
                new ApplicationError(
                    ERROR_TYPES.VALIDATION,
                    'Request contains security threats',
                    { threats: headerValidation.threats }
                ),
                context.awsRequestId
            );
        }

        // Log warnings for monitoring
        if (headerValidation.warnings.length > 0) {
            logger.warn('Security warnings detected', { warnings: headerValidation.warnings });
        }

        // Determine action from API Gateway event or use provided action
        let { action } = event;
        
        // If no action provided, determine from HTTP method and path
        if (!action && event.httpMethod && event.resource) {
            const method = event.httpMethod.toUpperCase();
            const resource = event.resource;
            
            if (method === 'GET' && resource.includes('/receipts/')) {
                action = 'get';
            }
        }
        
        // Validate and sanitize action parameter
        if (!action || typeof action !== 'string') {
            throw new ApplicationError(
                ERROR_TYPES.VALIDATION,
                'Action parameter is required'
            );
        }

        const sanitizedAction = sanitizeString(action, { maxLength: 50 });
        
        // Validate action against allowed actions (more specific than general threat detection)
        const allowedActions = ['getStatus', 'updatePreferences'];
        if (!allowedActions.includes(sanitizedAction.toLowerCase())) {
            logger.securityEvent('ACTION_SECURITY_VIOLATION', 'MEDIUM', {
                action: sanitizedAction,
                allowedActions
            });
            
            throw new ApplicationError(
                ERROR_TYPES.INVALID_ACTION,
                `Unknown action: ${sanitizedAction}`,
                { allowedActions }
            );
        }
        
        let result;
        switch (sanitizedAction) {
            case 'getStatus':
                result = await handleGetStatus(event, context, logger, metrics);
                break;
            case 'updatePreferences':
                result = await handleUpdatePreferences(event, context, logger, metrics);
                break;
            default:
                throw new ApplicationError(
                    ERROR_TYPES.VALIDATION,
                    `Unknown action: ${sanitizedAction}`
                );
        }

        const duration = Date.now() - startTime;
        metrics.addMetric('ReceiptProcessingDuration', duration, 'Milliseconds', { Action: sanitizedAction });
        metrics.addMetric('ReceiptProcessingSuccess', 1, 'Count', { Action: sanitizedAction });
        
        await metrics.publish();
        
        logger.info('Receipt processing request completed', {
            action: sanitizedAction,
            duration,
            statusCode: result.statusCode
        });

        return result;

    } catch (error) {
        const duration = Date.now() - startTime;
        const classifiedError = errorHandler.handleError(error, 'receipt-processing');
        
        metrics.addMetric('ReceiptProcessingError', 1, 'Count', { 
            ErrorType: classifiedError.type,
            Action: event.action || 'unknown'
        });
        metrics.addMetric('ReceiptProcessingDuration', duration, 'Milliseconds', { 
            Status: 'Error',
            Action: event.action || 'unknown'
        });
        
        await metrics.publish();
        
        return errorHandler.createErrorResponse(classifiedError, context?.awsRequestId);
    }
};

// Export handler with security headers middleware
exports.handler = withSecurityHeaders(mainHandler);



/**
 * Handles GET /receipts/{id}/status requests for polling processing status
 * Returns current processing status and extracted data when available
 * Optimized for frequent polling with minimal data transfer
 */
async function handleGetStatus(event, context, logger, metrics) {
    try {
        const validation = validateRequest(event);
        if (validation.error) return validation.error;
        
        const { userId, receiptId } = validation;
        
        if (!validateUUID(receiptId).isValid) {
            return createErrorResponse(400, 'INVALID_RECEIPT_ID', 'Invalid receipt ID format');
        }

        // Get receipt status from DynamoDB
        let receiptRecord;
        try {
            const result = await dynamodb.send(new GetCommand({
                TableName: RECEIPT_TABLE_NAME,
                Key: { receiptId },
                // Only fetch the fields needed for status polling to optimize performance
                ProjectionExpression: 'receiptId, userId, #status, extractedData, errorMessage, uploadedAt, processedAt, updatedAt, textractJobId',
                ExpressionAttributeNames: {
                    '#status': 'status'
                }
            }));
            
            receiptRecord = result.Item;
        } catch (error) {
            console.error('Failed to retrieve receipt status:', error);
            logger.error('Database error retrieving receipt status', {
                receiptId,
                userId,
                error: error.message
            });
            
            return {
                statusCode: 500,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                },
                body: JSON.stringify({
                    error: {
                        code: 'DATABASE_ERROR',
                        message: 'Failed to retrieve receipt status',
                        requestId: requestContext?.requestId,
                    },
                }),
            };
        }

        // Check if receipt exists
        if (!receiptRecord) {
            return {
                statusCode: 404,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                },
                body: JSON.stringify({
                    error: {
                        code: 'RECEIPT_NOT_FOUND',
                        message: 'Receipt not found',
                    },
                }),
            };
        }

        // Authorization check - ensure user owns this receipt
        if (receiptRecord.userId !== userId) {
            logger.securityEvent('RECEIPT_ACCESS_DENIED', 'MEDIUM', {
                receiptId,
                requestedBy: userId,
                actualOwner: receiptRecord.userId
            });
            
            return {
                statusCode: 403,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                },
                body: JSON.stringify({
                    error: {
                        code: 'ACCESS_DENIED',
                        message: 'Access denied to this receipt',
                    },
                }),
            };
        }

        // Prepare status response with only relevant information for polling
        const statusResponse = {
            receiptId: receiptRecord.receiptId,
            status: receiptRecord.status,
            uploadedAt: receiptRecord.uploadedAt,
            updatedAt: receiptRecord.updatedAt,
        };

        // Add processing-specific fields based on status
        if (receiptRecord.processedAt) {
            statusResponse.processedAt = receiptRecord.processedAt;
        }

        if (receiptRecord.textractJobId) {
            statusResponse.textractJobId = receiptRecord.textractJobId;
        }

        // Include extracted data if processing is complete
        if (receiptRecord.status === 'processed' && receiptRecord.extractedData) {
            try {
                // Parse the JSON string stored in DynamoDB
                statusResponse.extractedData = typeof receiptRecord.extractedData === 'string' 
                    ? JSON.parse(receiptRecord.extractedData)
                    : receiptRecord.extractedData;
            } catch (parseError) {
                console.error('Failed to parse extracted data:', parseError);
                logger.error('Failed to parse extracted data', {
                    receiptId,
                    extractedData: receiptRecord.extractedData,
                    error: parseError.message
                });
                // Still include the raw data for debugging
                statusResponse.extractedData = receiptRecord.extractedData;
            }
        }

        // Include error information if processing failed
        if (receiptRecord.status === 'failed' && receiptRecord.errorMessage) {
            statusResponse.errorMessage = receiptRecord.errorMessage;
        }

        // Add processing progress indicator for better UX
        let progressMessage = null;
        switch (receiptRecord.status) {
            case 'uploaded':
                progressMessage = 'Receipt uploaded successfully, waiting for processing to start';
                break;
            case 'processing':
                progressMessage = receiptRecord.textractJobId 
                    ? 'Processing receipt with OCR technology' 
                    : 'Preparing receipt for processing';
                break;
            case 'processed':
                progressMessage = 'Receipt processing completed successfully';
                break;
            case 'failed':
                progressMessage = 'Receipt processing failed';
                break;
        }

        if (progressMessage) {
            statusResponse.progressMessage = progressMessage;
        }

        // Log successful status check for monitoring
        logger.info('Receipt status retrieved successfully', {
            receiptId,
            userId,
            status: receiptRecord.status,
            hasExtractedData: !!receiptRecord.extractedData
        });

        // Add metrics for monitoring
        metrics.addMetric('ReceiptStatusCheck', 1, 'Count', { 
            Status: receiptRecord.status,
            HasExtractedData: receiptRecord.extractedData ? 'true' : 'false'
        });

        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                // Add cache headers to optimize polling
                'Cache-Control': receiptRecord.status === 'processed' || receiptRecord.status === 'failed' 
                    ? 'public, max-age=300' // Cache final states for 5 minutes
                    : 'no-cache', // Don't cache processing states
            },
            body: JSON.stringify(statusResponse),
        };

    } catch (error) {
        console.error('Unexpected error in handleGetStatus:', error);
        logger.error('Unexpected error in receipt status handler', {
            receiptId: event.receiptId,
            userId: event.requestContext?.identity?.cognitoIdentityId,
            error: error.message,
            stack: error.stack
        });
        
        return {
            statusCode: 500,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
            },
            body: JSON.stringify({
                error: {
                    code: 'INTERNAL_ERROR',
                    message: 'An unexpected error occurred while retrieving receipt status',
                    requestId: event.requestContext?.requestId,
                },
            }),
        };
    }
}



/*
 * Handles updatePreferences action to store OCR method and LLM model preferences
 * Updates the receipt record with processing preferences for Step Functions routing
 */
async function handleUpdatePreferences(event, context, logger, metrics) {
    try {
        const validation = validateRequest(event);
        if (validation.error) return validation.error;
        
        const { userId, receiptId } = validation;
        const { ocrMethod, llmModel } = event;
        
        if (!validateUUID(receiptId).isValid) {
            return createErrorResponse(400, 'INVALID_RECEIPT_ID', 'Invalid receipt ID format');
        }

        // Validate OCR method
        const allowedOcrMethods = ['textract-expense', 'textract-document', 'bedrock-data-automation', 'llm'];
        if (!ocrMethod || !allowedOcrMethods.includes(ocrMethod)) {
            return createErrorResponse(400, 'INVALID_OCR_METHOD', 'Invalid OCR method', { allowedMethods: allowedOcrMethods });
        }

        // Validate LLM model if OCR method is LLM
        if (ocrMethod === 'llm' && !llmModel) {
            return createErrorResponse(400, 'MISSING_LLM_MODEL', 'LLM model is required when using LLM OCR method');
        }

        // Convert to display names for storage
        const ocrMethodDisplayName = getOcrMethodDisplayName(ocrMethod);
        const llmModelDisplayName = getLlmModelDisplayName(llmModel);
        
        logger.info('Updating receipt OCR preferences', { 
            receiptId, 
            userId, 
            ocrMethod, 
            ocrMethodDisplayName,
            llmModel, 
            llmModelDisplayName 
        });

        // First, verify the receipt exists and user has access
        const getResult = await dynamodb.get({
            TableName: RECEIPT_TABLE_NAME,
            Key: { receiptId },
            ProjectionExpression: 'receiptId, userId, #status',
            ExpressionAttributeNames: { '#status': 'status' }
        }).promise();

        if (!getResult.Item) {
            return createErrorResponse(404, 'RECEIPT_NOT_FOUND', 'Receipt not found');
        }

        if (getResult.Item.userId !== userId) {
            return createErrorResponse(403, 'ACCESS_DENIED', 'Access denied to this receipt');
        }

        // Update receipt with OCR preferences
        const updateParams = {
            TableName: RECEIPT_TABLE_NAME,
            Key: { receiptId },
            UpdateExpression: 'SET ocrMethod = :ocrMethod, ocrMethodDisplayName = :ocrMethodDisplayName, updatedAt = :updatedAt',
            ExpressionAttributeValues: {
                ':ocrMethod': ocrMethod, // Keep original code for processing
                ':ocrMethodDisplayName': ocrMethodDisplayName, // Display name for UI
                ':updatedAt': new Date().toISOString()
            }
        };

        // Add LLM model if specified
        if (ocrMethod === 'llm' && llmModel) {
            updateParams.UpdateExpression += ', llmModel = :llmModel, llmModelDisplayName = :llmModelDisplayName';
            updateParams.ExpressionAttributeValues[':llmModel'] = llmModel; // Keep original model ID
            updateParams.ExpressionAttributeValues[':llmModelDisplayName'] = llmModelDisplayName; // Display name
        }

        await dynamodb.update(updateParams).promise();

        logger.info('Successfully updated receipt OCR preferences', { 
            receiptId, 
            ocrMethod: ocrMethodDisplayName, 
            llmModel: llmModelDisplayName 
        });

        return createSuccessResponse({
            receiptId,
            ocrMethod: ocrMethodDisplayName,
            llmModel: llmModelDisplayName,
            message: 'OCR preferences updated successfully'
        });

    } catch (error) {
        logger.error('Error updating receipt preferences', { error: error.message, receiptId: event.receiptId });
        console.error('Error in handleUpdatePreferences:', error);
        return createErrorResponse(500, 'UPDATE_ERROR', 'Failed to update receipt preferences', error.message);
    }
}