// Expense Management Lambda Function
// Handles CRUD operations for expenses, categorization, and workflow integration

const AWS = require('aws-sdk');
const uuid = require('uuid');

// Initialize AWS services
let dynamodb, stepfunctions;

// Initialize AWS services with region configuration
function initializeAWS() {
    if (!dynamodb) {
        if (!process.env.AWS_REGION) {
            throw new Error('AWS_REGION environment variable is not set');
        }
        AWS.config.update({ region: process.env.AWS_REGION });
        dynamodb = new AWS.DynamoDB.DocumentClient();
        stepfunctions = new AWS.StepFunctions();
    }
}

// Environment variables
const EXPENSE_TABLE_NAME = process.env.EXPENSE_TABLE_NAME || 'Expenses';
const RECEIPT_TABLE_NAME = process.env.RECEIPT_TABLE_NAME || 'Receipts';
const USER_TABLE_NAME = process.env.USER_TABLE_NAME || 'Users';

// Business rules configuration
const BUSINESS_RULES = {
    MAX_AMOUNT: 999999.99,
    MIN_AMOUNT: 0.01,
    VALID_CURRENCIES: ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'NOK', 'SEK', 'DKK', 'CHF'],
    VALID_CATEGORIES: ['travel', 'accommodation', 'meals', 'other'],
    VALID_STATUSES: ['draft', 'submitted']
};



// Standard CORS headers - use CloudFront domain from environment variable
const getCorsHeaders = () => ({
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Amz-Date, X-Api-Key, X-Requested-With',
    'Access-Control-Allow-Credentials': 'true',
});

const CORS_HEADERS = getCorsHeaders();

const mainHandler = async (event, context) => {
    // Initialize AWS services
    initializeAWS();

    const startTime = Date.now();

    try {
        console.log('Expense management request started', {
            httpMethod: event.httpMethod,
            path: event.path
        });
        // Handle CORS preflight requests
        if (event.httpMethod === 'OPTIONS') {
            return {
                statusCode: 200,
                headers: CORS_HEADERS,
                body: '',
            };
        }

        // Extract user ID from Cognito JWT token (same method as presigned URL Lambda)
        let userId;
        const authHeader = event.headers?.Authorization || event.headers?.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return {
                statusCode: 401,
                headers: CORS_HEADERS,
                body: JSON.stringify({ error: 'Authorization required' })
            };
        }

        // API Gateway Cognito Authorizer validates the token
        // Extract user ID from authorizer context
        userId = event.requestContext?.authorizer?.claims?.sub;
        
        if (!userId) {
            return {
                statusCode: 401,
                headers: CORS_HEADERS,
                body: JSON.stringify({ error: 'Authorization required' })
            };
        }

        // Add user info to event for handlers (for backward compatibility)
        event.user = {
            userId: userId,
            sub: userId
        };

        // Determine action from HTTP method and path
        const httpMethod = event.httpMethod;
        const pathParameters = event.pathParameters || {};

        let action;
        if (httpMethod === 'POST' && !pathParameters.id) {
            action = 'create';
        } else if (httpMethod === 'GET' && !pathParameters.id) {
            action = 'list';
        } else if (httpMethod === 'GET' && pathParameters.id) {
            action = 'get';
        } else if (httpMethod === 'PUT' && pathParameters.id) {
            action = 'update';
        } else if (httpMethod === 'DELETE' && pathParameters.id) {
            action = 'delete';
        } else {
            throw new Error(`Unsupported method ${httpMethod} for path ${event.path}`);
        }

        console.log('Expense management request:', {
            action,
            httpMethod,
            path: event.path,
            userId: event.user?.userId
        });

        let result;
        switch (action) {
            case 'create':
                result = await handleCreate(event);
                break;
            case 'list':
                result = await handleList(event);
                break;
            case 'get':
                result = await handleGet(event);
                break;
            default:
                throw new Error(`Unknown action: ${action}`);
        }

        const duration = Date.now() - startTime;
        
        console.log('Expense management request completed', {
            action,
            duration,
            statusCode: result.statusCode
        });

        return result;

    } catch (error) {
        const duration = Date.now() - startTime;
        
        console.error('Expense management error', {
            error: error.message,
            action: event.action || 'unknown',
            duration
        });
        
        return {
            statusCode: 500,
            headers: CORS_HEADERS,
            body: JSON.stringify({
                success: false,
                error: {
                    code: 'INTERNAL_ERROR',
                    message: error.message,
                    requestId: context.awsRequestId
                }
            })
        };
    }
};

// Export handler directly
exports.handler = mainHandler;

async function handleCreate(event) {
    try {
        console.log('handleCreate called:', {
            httpMethod: event.httpMethod,
            userId: event.user?.userId
        });

        // Parse request body
        let requestBody;
        try {
            requestBody = JSON.parse(event.body || '{}');
            console.log('Parsed request body:', {
                title: requestBody.title,
                amount: requestBody.amount,
                currency: requestBody.currency,
                category: requestBody.category,
                hasReceiptId: !!requestBody.receiptId
            });
        } catch (error) {
            console.error('JSON parse error', error.message);
            return createErrorResponse(400, 'INVALID_JSON', 'Invalid JSON in request body');
        }

        const { receiptId, title, description, amount, currency, category, expenseDate, merchantName, paymentMethod, projectId, status, ocrMetadata } = requestBody;
        const userId = event.user.userId; // Get userId from authenticated user

        console.log('Extracted data:', {
            userId, 
            hasReceiptId: !!receiptId,
            amount, 
            currency, 
            category, 
            expenseDate, 
            status
        });

        // Validate required fields
        const validationErrors = validateCreateExpenseRequest({
            userId, receiptId, title, description, amount, currency, category, expenseDate, merchantName, paymentMethod, projectId
        });

        if (validationErrors.length > 0) {
            console.log('Validation failed:', {
                errorCount: validationErrors.length,
                fields: validationErrors.map(e => e.field)
            });
        }

        if (validationErrors.length > 0) {
            console.error('Validation failed', {
                errors: validationErrors,
                receivedData: { userId, receiptId, title, description, amount, currency, category, expenseDate }
            });
            return createErrorResponse(400, 'VALIDATION_ERROR', 'Invalid expense data', {
                errors: validationErrors,
                receivedData: { userId, receiptId, title, description, amount, currency, category, expenseDate, merchantName, paymentMethod, projectId }
            });
        }

        // Generate expense ID and timestamps
        const expenseId = uuid.v4();
        const now = new Date().toISOString();

        // Use provided category or default to 'other'
        const suggestedCategory = category || 'other';

        // Determine status and set appropriate timestamps
        const expenseStatus = status === 'submitted' ? 'submitted' : 'draft';
        const submittedAt = expenseStatus === 'submitted' ? now : null;

        console.log('Status handling:', {
            requestStatus: status,
            finalStatus: expenseStatus,
            submittedAt
        });

        // Create expense object - only include fields that have values
        const expense = {
            expenseId,
            userId,
            title: title.trim(),
            amount: parseFloat(amount.toFixed(2)),
            currency: currency.toUpperCase(),
            category: suggestedCategory,
            expenseDate,
            status: expenseStatus,
            createdAt: now,
            updatedAt: now
        };

        // Add optional fields only if they have values
        if (receiptId) expense.receiptId = receiptId;
        if (description && description.trim()) expense.description = description.trim();
        if (merchantName && merchantName.trim()) expense.merchantName = merchantName.trim();
        if (paymentMethod && paymentMethod.trim()) expense.paymentMethod = paymentMethod.trim();
        if (projectId) expense.projectId = projectId;
        if (submittedAt) expense.submittedAt = submittedAt;
        
        // Add OCR metadata if present (for expenses created via OCR)
        if (ocrMetadata && typeof ocrMetadata === 'object') {
            expense.ocrMetadata = ocrMetadata;
            console.log('OCR metadata included:', {
                method: ocrMetadata.method,
                processingTime: ocrMetadata.processingTime,
                confidence: ocrMetadata.confidence
            });
        }

        // Apply business rules
        const businessRuleValidation = validateBusinessRules(expense);
        if (!businessRuleValidation.isValid) {
            return createErrorResponse(400, 'BUSINESS_RULE_VIOLATION', businessRuleValidation.message, businessRuleValidation.details);
        }

        console.log('Final expense object to save:', {
            expenseId: expense.expenseId,
            userId: expense.userId,
            amount: expense.amount,
            currency: expense.currency,
            category: expense.category,
            status: expense.status
        });

        // Save to DynamoDB
        await dynamodb.put({
            TableName: EXPENSE_TABLE_NAME,
            Item: expense,
            ConditionExpression: 'attribute_not_exists(expenseId)'
        }).promise();

        console.log('Expense created successfully', { expenseId });

        return {
            statusCode: 201,
            headers: CORS_HEADERS,
            body: JSON.stringify({
                success: true,
                data: expense,
                requestId: event.requestContext?.requestId
            }),
        };

    } catch (error) {
        console.error('Error creating expense', error.message);

        if (error.code === 'ConditionalCheckFailedException') {
            return createErrorResponse(409, 'EXPENSE_EXISTS', 'Expense with this ID already exists');
        }

        return createErrorResponse(500, 'INTERNAL_ERROR', 'Failed to create expense');
    }
}

async function handleList(event) {
    try {
        const queryParams = event.queryStringParameters || {};
        const {
            status,
            category,
            startDate,
            endDate,
            minAmount,
            maxAmount,
            limit = 50,
            nextToken
        } = queryParams;
        const userId = event.user.userId;

        // Validate pagination parameters
        const pageLimit = Math.min(parseInt(limit) || 50, 100); // Max 100 items per page

        let dbQueryParams;

        if (userId) {
            // Query by user ID using GSI
            dbQueryParams = {
                TableName: EXPENSE_TABLE_NAME,
                IndexName: 'user-index',
                KeyConditionExpression: 'userId = :userId',
                ExpressionAttributeValues: {
                    ':userId': userId
                },
                ScanIndexForward: false, // Most recent first
                Limit: pageLimit
            };
        } else if (status) {
            // Query by status using GSI
            dbQueryParams = {
                TableName: EXPENSE_TABLE_NAME,
                IndexName: 'status-index',
                KeyConditionExpression: '#status = :status',
                ExpressionAttributeNames: {
                    '#status': 'status'
                },
                ExpressionAttributeValues: {
                    ':status': status
                },
                ScanIndexForward: false,
                Limit: pageLimit
            };
        } else {
            // Scan all expenses (use with caution in production)
            dbQueryParams = {
                TableName: EXPENSE_TABLE_NAME,
                Limit: pageLimit
            };
        }

        // Add pagination token if provided
        if (nextToken) {
            try {
                dbQueryParams.ExclusiveStartKey = JSON.parse(Buffer.from(nextToken, 'base64').toString());
            } catch (error) {
                return createErrorResponse(400, 'INVALID_TOKEN', 'Invalid pagination token');
            }
        }

        // Execute query or scan
        let result;
        if (userId || status) {
            result = await dynamodb.query(dbQueryParams).promise();
        } else {
            result = await dynamodb.scan(dbQueryParams).promise();
        }

        let expenses = result.Items || [];

        // Apply additional filters
        expenses = applyExpenseFilters(expenses, {
            category,
            startDate,
            endDate,
            minAmount: minAmount ? parseFloat(minAmount) : null,
            maxAmount: maxAmount ? parseFloat(maxAmount) : null
        });

        // Prepare pagination token for next page
        let responseNextToken = null;
        if (result.LastEvaluatedKey) {
            responseNextToken = Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64');
        }

        return {
            statusCode: 200,
            headers: CORS_HEADERS,
            body: JSON.stringify({
                success: true,
                data: {
                    expenses,
                    nextToken: responseNextToken,
                    count: expenses.length
                },
                requestId: event.requestContext?.requestId
            }),
        };

    } catch (error) {
        console.error('Error listing expenses', error.message);
        return createErrorResponse(500, 'INTERNAL_ERROR', 'Failed to list expenses');
    }
}

async function handleGet(event) {
    try {
        const expenseId = event.pathParameters?.id;
        const userId = event.user.userId;

        if (!expenseId) {
            return createErrorResponse(400, 'MISSING_EXPENSE_ID', 'Expense ID is required');
        }

        // Validate expense ID format
        if (!isValidUUID(expenseId)) {
            return createErrorResponse(400, 'INVALID_EXPENSE_ID', 'Invalid expense ID format');
        }

        // Get expense from DynamoDB
        const result = await dynamodb.get({
            TableName: EXPENSE_TABLE_NAME,
            Key: { expenseId }
        }).promise();

        if (!result.Item) {
            return createErrorResponse(404, 'EXPENSE_NOT_FOUND', 'Expense not found');
        }

        const expense = result.Item;

        // Check if user has permission to view this expense
        if (userId && expense.userId !== userId) {
            // For now, only allow users to view their own expenses
            return createErrorResponse(403, 'ACCESS_DENIED', 'You do not have permission to view this expense');
        }

        // If expense has a receipt, fetch OCR method information
        if (expense.receiptId) {
            try {
                const receiptResult = await dynamodb.get({
                    TableName: RECEIPT_TABLE_NAME,
                    Key: { receiptId: expense.receiptId },
                    ProjectionExpression: 'ocrMethod, ocrMethodDisplayName, llmModel, llmModelDisplayName'
                }).promise();

                if (receiptResult.Item) {
                    // Use display names for UI, but keep original codes available
                    expense.ocrMethod = receiptResult.Item.ocrMethodDisplayName || receiptResult.Item.ocrMethod;
                    expense.ocrMethodCode = receiptResult.Item.ocrMethod; // Keep original code
                    if (receiptResult.Item.llmModelDisplayName || receiptResult.Item.llmModel) {
                        expense.llmModel = receiptResult.Item.llmModelDisplayName || receiptResult.Item.llmModel;
                        expense.llmModelCode = receiptResult.Item.llmModel; // Keep original code
                    }
                }
            } catch (error) {
                console.error('Error fetching receipt OCR method:', error);
                // Continue without OCR method if receipt fetch fails
            }
        }

        return {
            statusCode: 200,
            headers: CORS_HEADERS,
            body: JSON.stringify({
                success: true,
                data: expense,
                requestId: event.requestContext?.requestId
            }),
        };

    } catch (error) {
        console.error('Error getting expense', error.message);
        return createErrorResponse(500, 'INTERNAL_ERROR', 'Failed to retrieve expense');
    }
}



// Helper Functions

function validateCreateExpenseRequest(request) {
    const errors = [];

    // Required fields validation
    if (!request.userId) {
        errors.push({ field: 'userId', message: 'User ID is required' });
    }

    if (!request.title || typeof request.title !== 'string' || request.title.trim().length === 0) {
        errors.push({ field: 'title', message: 'Title is required and must be a non-empty string' });
    } else if (request.title.length > 200) {
        errors.push({ field: 'title', message: 'Title must not exceed 200 characters' });
    }

    if (typeof request.amount !== 'number' || request.amount <= 0) {
        errors.push({ field: 'amount', message: 'Amount must be a positive number' });
    } else if (request.amount > BUSINESS_RULES.MAX_AMOUNT) {
        errors.push({ field: 'amount', message: `Amount must not exceed ${BUSINESS_RULES.MAX_AMOUNT}` });
    }

    if (!request.currency || !BUSINESS_RULES.VALID_CURRENCIES.includes(request.currency.toUpperCase())) {
        errors.push({ field: 'currency', message: `Currency must be one of: ${BUSINESS_RULES.VALID_CURRENCIES.join(', ')}` });
    }

    if (!request.category || !BUSINESS_RULES.VALID_CATEGORIES.includes(request.category)) {
        errors.push({ field: 'category', message: `Category must be one of: ${BUSINESS_RULES.VALID_CATEGORIES.join(', ')}` });
    }

    if (!request.expenseDate || !isValidDate(request.expenseDate)) {
        errors.push({ field: 'expenseDate', message: 'Expense date must be a valid date in YYYY-MM-DD format' });
    } else if (new Date(request.expenseDate) > new Date()) {
        errors.push({ field: 'expenseDate', message: 'Expense date cannot be in the future' });
    }

    // Optional fields validation
    if (request.description && request.description.length > 1000) {
        errors.push({ field: 'description', message: 'Description must not exceed 1000 characters' });
    }

    if (request.merchantName && request.merchantName.length > 100) {
        errors.push({ field: 'merchantName', message: 'Merchant name must not exceed 100 characters' });
    }

    if (request.paymentMethod && request.paymentMethod.length > 50) {
        errors.push({ field: 'paymentMethod', message: 'Payment method must not exceed 50 characters' });
    }

    if (request.receiptId && !isValidReceiptId(request.receiptId)) {
        errors.push({ field: 'receiptId', message: 'Receipt ID must be a valid receipt identifier' });
    }

    if (request.projectId && !isValidUUID(request.projectId)) {
        errors.push({ field: 'projectId', message: 'Project ID must be a valid UUID' });
    }

    return errors;
}

function validateBusinessRules(expense) {
    const violations = [];

    // Amount validation
    if (expense.amount < BUSINESS_RULES.MIN_AMOUNT) {
        violations.push(`Amount must be at least ${BUSINESS_RULES.MIN_AMOUNT}`);
    }

    if (expense.amount > BUSINESS_RULES.MAX_AMOUNT) {
        violations.push(`Amount must not exceed ${BUSINESS_RULES.MAX_AMOUNT}`);
    }

    // Date validation removed for demo - allow any past date for testing purposes

    return {
        isValid: violations.length === 0,
        message: violations.length > 0 ? 'Business rule violations detected' : null,
        details: violations
    };
}



function applyExpenseFilters(expenses, filters) {
    return expenses.filter(expense => {
        // Category filter
        if (filters.category && expense.category !== filters.category) {
            return false;
        }

        // Date range filter
        if (filters.startDate && expense.expenseDate < filters.startDate) {
            return false;
        }

        if (filters.endDate && expense.expenseDate > filters.endDate) {
            return false;
        }

        // Amount range filter
        if (filters.minAmount !== null && expense.amount < filters.minAmount) {
            return false;
        }

        if (filters.maxAmount !== null && expense.amount > filters.maxAmount) {
            return false;
        }

        return true;
    });
}

// Helper function to create error responses
function createErrorResponse(statusCode, errorCode, message, details = null) {
    return {
        statusCode,
        headers: CORS_HEADERS,
        body: JSON.stringify({
            success: false,
            error: {
                code: errorCode,
                message,
                details
            }
        }),
    };
}

function isValidUUID(uuid) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
}

function isValidReceiptId(receiptId) {
    // Accept both UUID format and receipt-{timestamp}-{randomstring} format
    if (isValidUUID(receiptId)) {
        return true;
    }
    // Receipt ID format: receipt-{timestamp}-{randomstring}
    const receiptIdRegex = /^receipt-\d+-[a-z0-9]+$/i;
    return receiptIdRegex.test(receiptId);
}

function isValidDate(dateString) {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(dateString)) {
        return false;
    }

    const date = new Date(dateString);
    return date instanceof Date && !isNaN(date.getTime());
}