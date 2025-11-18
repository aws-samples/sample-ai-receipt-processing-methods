// Receipt Presigned URL Lambda Function
// Generates S3 presigned POST URLs for direct receipt uploads

const { S3Client } = require('@aws-sdk/client-s3');
const { createPresignedPost } = require('@aws-sdk/s3-presigned-post');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, PutCommand } = require('@aws-sdk/lib-dynamodb');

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

// Initialize AWS services
if (!process.env.AWS_REGION) {
  throw new Error('AWS_REGION environment variable is not set');
}
const s3Client = new S3Client({ region: process.env.AWS_REGION });
const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION });
const dynamodb = DynamoDBDocumentClient.from(dynamoClient);

// Environment variables
const RECEIPT_BUCKET_NAME = process.env.RECEIPT_BUCKET_NAME;
const RECEIPT_TABLE_NAME = process.env.RECEIPT_TABLE_NAME;
const REGION = process.env.REGION;

// File validation constants
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const MIN_FILE_SIZE = 1024; // 1KB
const ALLOWED_MIME_TYPES = [
    'image/jpeg',
    'image/jpg', 
    'image/png',
    'image/gif',
    'image/bmp',
    'image/tiff',
    'image/webp',
    'application/pdf'
];

const ALLOWED_EXTENSIONS = [
    '.jpg', '.jpeg', '.png', '.gif', '.bmp', '.tiff', '.tif', '.webp', '.pdf'
];

/**
 * Validates file upload parameters
 * @param {string} filename - Original filename
 * @param {string} contentType - MIME type
 * @param {number} fileSize - File size in bytes
 * @throws {Error} If validation fails
 */
function validateFileParameters(filename, contentType, fileSize) {
    // Validate filename
    if (!filename || typeof filename !== 'string') {
        throw new Error('Filename is required and must be a string');
    }

    // Basic filename sanitization
    const sanitizedFilename = filename.replace(/[^a-zA-Z0-9._-]/g, '_').substring(0, 255);

    // Check file extension
    const extension = filename.toLowerCase().substring(filename.lastIndexOf('.'));
    if (!ALLOWED_EXTENSIONS.includes(extension)) {
        throw new Error(`File extension ${extension} is not allowed. Allowed extensions: ${ALLOWED_EXTENSIONS.join(', ')}`);
    }

    // Validate content type
    if (!contentType || typeof contentType !== 'string') {
        throw new Error('Content type is required');
    }

    if (!ALLOWED_MIME_TYPES.includes(contentType.toLowerCase())) {
        throw new Error(`Content type ${contentType} is not allowed. Allowed types: ${ALLOWED_MIME_TYPES.join(', ')}`);
    }

    // Validate file size
    if (!fileSize || typeof fileSize !== 'number') {
        throw new Error('File size is required and must be a number');
    }

    if (fileSize < MIN_FILE_SIZE) {
        throw new Error(`File size ${fileSize} bytes is too small. Minimum size: ${MIN_FILE_SIZE} bytes`);
    }

    if (fileSize > MAX_FILE_SIZE) {
        throw new Error(`File size ${fileSize} bytes exceeds maximum allowed size: ${MAX_FILE_SIZE} bytes`);
    }

    return { sanitizedFilename };
}

/**
 * Creates a receipt record in DynamoDB
 * @param {string} receiptId - Generated receipt ID
 * @param {string} userId - User ID from Cognito
 * @param {string} filename - Original filename
 * @param {string} s3Key - S3 object key
 * @param {string} contentType - MIME type
 * @param {number} fileSize - File size in bytes
 * @param {string} ocrMethod - OCR processing method
 * @param {string} llmModel - LLM model (if using LLM OCR method)
 */
async function createReceiptRecord(receiptId, userId, filename, s3Key, contentType, fileSize, ocrMethod, llmModel, ocrMethodDisplayName, llmModelDisplayName) {
    const now = new Date().toISOString();
    
    const receiptRecord = {
        receiptId,
        userId,
        originalFilename: filename,
        s3Key,
        contentType,
        fileSize,
        status: 'uploaded',
        uploadedAt: now,
        createdAt: now,
        updatedAt: now,
        // Additional metadata for tracking
        uploadSource: 'presigned-url',
        processingAttempts: 0,
        // OCR preferences from user selection (store both code and display name)
        ocrMethod: ocrMethod || 'textract-expense', // Keep original code for processing
        ocrMethodDisplayName: ocrMethodDisplayName || 'Amazon Textract (Expense Analysis)', // Display name for UI
        llmModel: llmModel || null, // Keep original model ID for processing
        llmModelDisplayName: llmModelDisplayName || null // Display name for UI
    };

    const command = new PutCommand({
        TableName: RECEIPT_TABLE_NAME,
        Item: receiptRecord,
        ConditionExpression: 'attribute_not_exists(receiptId)' // Prevent duplicates
    });

    try {
        await dynamodb.send(command);
        return receiptRecord;
    } catch (error) {
        if (error.name === 'ConditionalCheckFailedException') {
            throw new Error('Receipt ID already exists');
        }
        throw new Error(`Failed to create receipt record: ${error.message}`);
    }
}

/**
 * Generates S3 presigned POST URL with security policies
 * @param {string} s3Key - S3 object key
 * @param {string} contentType - MIME type
 * @param {number} fileSize - File size in bytes
 * @returns {Object} Presigned POST data
 */
async function generatePresignedPost(s3Key, contentType, fileSize) {
    const expiresIn = 300; // 5 minutes
    
    const conditions = [
        ['content-length-range', MIN_FILE_SIZE, MAX_FILE_SIZE],
        ['eq', '$Content-Type', contentType],
        ['eq', '$key', s3Key],
        ['eq', '$x-amz-server-side-encryption', 'AES256']
        // Remove the problematic starts-with condition for now
    ];

    const fields = {
        'Content-Type': contentType,
        'x-amz-server-side-encryption': 'AES256'
    };

    try {
        const presignedPost = await createPresignedPost(s3Client, {
            Bucket: RECEIPT_BUCKET_NAME,
            Key: s3Key,
            Conditions: conditions,
            Fields: fields,
            Expires: expiresIn
        });

        return {
            uploadUrl: presignedPost.url,
            fields: presignedPost.fields,
            expiresIn
        };
    } catch (error) {
        throw new Error(`Failed to generate presigned URL: ${error.message}`);
    }
}

/**
 * Main handler for presigned URL generation
 */
exports.handler = async (event, context) => {
    console.log('🚀 Lambda function started');
    // Log safe event details only (no sensitive headers)
    console.log('📝 Request:', {
        httpMethod: event.httpMethod,
        path: event.path,
        requestId: context.requestId
    });
    
    const startTime = Date.now();
    
    try {
        console.log('🔐 Checking authentication...');
        
        // API Gateway Cognito Authorizer validates the token
        // Extract user ID from authorizer context
        const userId = event.requestContext?.authorizer?.claims?.sub;
        
        if (!userId) {
            console.log('❌ No user ID found in authorizer context');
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

        // Parse request body
        let requestBody;
        try {
            requestBody = JSON.parse(event.body || '{}');
            console.log('📝 Request body:', {
                filename: requestBody.filename,
                contentType: requestBody.contentType,
                fileSize: requestBody.fileSize,
                ocrMethod: requestBody.ocrMethod
            });
        } catch (error) {
            console.log('❌ Invalid JSON in request body:', error.message);
            return {
                statusCode: 400,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                    'Access-Control-Allow-Credentials': 'true'
                },
                body: JSON.stringify({ error: 'Invalid JSON in request body' })
            };
        }

        const { filename, contentType, fileSize, ocrMethod, llmModel } = requestBody;

        // Validate file parameters
        const { sanitizedFilename } = validateFileParameters(filename, contentType, fileSize);

        // Validate and set OCR preferences
        const validOcrMethods = ['textract-expense', 'textract-document', 'bedrock-data-automation', 'llm'];
        const selectedOcrMethod = ocrMethod && validOcrMethods.includes(ocrMethod) ? ocrMethod : 'textract-expense';
        const selectedLlmModel = selectedOcrMethod === 'llm' && llmModel ? llmModel : null;

        // Convert to display names for storage
        const ocrMethodDisplayName = getOcrMethodDisplayName(selectedOcrMethod);
        const llmModelDisplayName = selectedLlmModel ? getLlmModelDisplayName(selectedLlmModel) : null;
        
        console.log('📝 OCR preferences:', { 
            selectedOcrMethod, 
            ocrMethodDisplayName,
            selectedLlmModel, 
            llmModelDisplayName 
        });

        // Generate receipt ID and S3 key
        const receiptId = `receipt-${Date.now()}-${Math.random().toString(36).substring(2)}`;
        const s3Key = `${userId}/${receiptId}/${sanitizedFilename}`;

        // Generating presigned URL for receipt upload

        // Create receipt record in DynamoDB
        const receiptRecord = await createReceiptRecord(
            receiptId,
            userId,
            sanitizedFilename,
            s3Key,
            contentType,
            fileSize,
            selectedOcrMethod,
            selectedLlmModel,
            ocrMethodDisplayName,
            llmModelDisplayName
        );

        // Generate presigned POST URL
        const presignedPost = await generatePresignedPost(s3Key, contentType, fileSize);

        const response = {
            receiptId,
            uploadUrl: presignedPost.uploadUrl,
            fields: presignedPost.fields,
            expiresIn: presignedPost.expiresIn,
            s3Key,
            maxFileSize: MAX_FILE_SIZE,
            allowedTypes: ALLOWED_MIME_TYPES
        };

        const duration = Date.now() - startTime;
        
        // Presigned URL generated successfully

        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                'Access-Control-Allow-Credentials': 'true'
            },
            body: JSON.stringify(response)
        };

    } catch (error) {
        const duration = Date.now() - startTime;
        
        console.error('❌ Presigned URL generation failed:', {
            error: error.message,
            stack: error.stack,
            duration
        });

        return {
            statusCode: 500,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                'Access-Control-Allow-Credentials': 'true'
            },
            body: JSON.stringify({ 
                error: 'Internal server error',
                message: error.message,
                requestId: context.awsRequestId
            })
        };
    }
};

// Export for testing
exports.validateFileParameters = validateFileParameters;
exports.createReceiptRecord = createReceiptRecord;
exports.generatePresignedPost = generatePresignedPost;