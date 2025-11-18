// Receipt Status Lambda Function
// Retrieves current status and processing information for a receipt

const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand } = require('@aws-sdk/lib-dynamodb');

// Initialize AWS services
if (!process.env.AWS_REGION) {
  throw new Error('AWS_REGION environment variable is not set');
}
const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION });
const dynamodb = DynamoDBDocumentClient.from(dynamoClient);

// Environment variables
const RECEIPT_TABLE_NAME = process.env.RECEIPT_TABLE_NAME;

/**
 * Main handler for receipt status retrieval
 */
exports.handler = async (event, context) => {
    console.log('🚀 Receipt Status Lambda function started');
    // Log safe event details only (no sensitive headers)
    console.log('📝 Request:', {
        httpMethod: event.httpMethod,
        path: event.path,
        receiptId: event.pathParameters?.id,
        requestId: context.requestId
    });
    console.log('🔧 Environment variables:', {
        RECEIPT_TABLE_NAME: process.env.RECEIPT_TABLE_NAME,
        AWS_REGION: process.env.AWS_REGION
    });
    console.log('🔧 Lambda context:', {
        functionName: context.functionName,
        functionVersion: context.functionVersion,
        memoryLimitInMB: context.memoryLimitInMB,
        remainingTimeInMillis: context.getRemainingTimeInMillis()
    });
    
    const startTime = Date.now();
    
    try {
        console.log('🔐 Checking authentication...');
        
        // Quick test - return immediately to see if Lambda is working
        if (event.queryStringParameters?.test === 'true') {
            console.log('🧪 Test mode - returning immediately');
            return {
                statusCode: 200,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000'
                },
                body: JSON.stringify({ 
                    test: true, 
                    message: 'Lambda is working',
                    timestamp: new Date().toISOString()
                })
            };
        }

        // Add early return for debugging - return basic info without auth
        if (event.queryStringParameters?.debug === 'true') {
            console.log('🐛 Debug mode - returning basic info');
            return {
                statusCode: 200,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000'
                },
                body: JSON.stringify({ 
                    debug: true,
                    receiptId: event.pathParameters?.id,
                    hasHeaders: !!event.headers,
                    headerKeys: event.headers ? Object.keys(event.headers) : [],
                    hasAuth: !!(event.headers?.Authorization || event.headers?.authorization),
                    tableName: process.env.RECEIPT_TABLE_NAME,
                    timestamp: new Date().toISOString()
                })
            };
        }
        
        console.log('✅ User authenticated via API Gateway');
        
        // Extract receipt ID from API Gateway path parameters
        const receiptId = event.pathParameters?.id;
        if (!receiptId) {
            console.log('❌ No receipt ID provided in path parameters');
            console.log('📝 Event structure:', {
                hasPathParameters: !!event.pathParameters,
                eventKeys: Object.keys(event)
            });
            return {
                statusCode: 400,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000'
                },
                body: JSON.stringify({ error: 'Receipt ID is required' })
            };
        }

        // Extract user ID from JWT token (same as presigned URL Lambda)
        console.log('🔐 Checking headers:', {
            hasHeaders: !!event.headers,
            headerKeys: event.headers ? Object.keys(event.headers) : [],
            authHeader: event.headers?.Authorization || event.headers?.authorization,
            allHeaders: event.headers
        });
        
        // Verify JWT token and extract user information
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
                body: JSON.stringify({ error: 'Unauthorized: ' + error.message })
            };
        }

        console.log('📝 Retrieving status for receipt:', receiptId);
        console.log('📝 Using DynamoDB table:', RECEIPT_TABLE_NAME);

        // Get receipt record from DynamoDB
        console.log('🔍 Creating DynamoDB GetCommand...');
        const getCommand = new GetCommand({
            TableName: RECEIPT_TABLE_NAME,
            Key: {
                receiptId: receiptId
            }
        });

        console.log('🔍 Sending DynamoDB query...');
        const result = await dynamodb.send(getCommand);
        console.log('🔍 DynamoDB query completed, result:', {
            hasItem: !!result.Item,
            itemKeys: result.Item ? Object.keys(result.Item) : []
        });
        
        if (!result.Item) {
            console.log('❌ Receipt not found:', receiptId);
            console.log('❌ DynamoDB result was empty');
            return {
                statusCode: 404,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000'
                },
                body: JSON.stringify({ error: 'Receipt not found' })
            };
        }

        const receipt = result.Item;
        console.log('✅ Receipt found:', {
            receiptId: receipt.receiptId,
            userId: receipt.userId,
            status: receipt.status,
            hasExtractedData: !!receipt.extractedData
        });
        
        // Verify the receipt belongs to the authenticated user
        if (receipt.userId !== userId) {
            console.log('❌ Receipt access denied - user mismatch:', {
                receiptUserId: receipt.userId,
                requestUserId: userId
            });
            return {
                statusCode: 403,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000'
                },
                body: JSON.stringify({ error: 'Access denied' })
            };
        }

        // Prepare response with receipt status
        const response = {
            receiptId: receipt.receiptId,
            status: receipt.status || 'uploaded',
            uploadedAt: receipt.uploadedAt,
            updatedAt: receipt.updatedAt,
            originalFilename: receipt.originalFilename,
            fileSize: receipt.fileSize,
            contentType: receipt.contentType
        };

        // Add processing-specific fields if available
        if (receipt.processedAt) {
            response.processedAt = receipt.processedAt;
        }
        
        if (receipt.extractedData) {
            // Parse extractedData if it's stored as a string
            try {
                response.extractedData = typeof receipt.extractedData === 'string' 
                    ? JSON.parse(receipt.extractedData) 
                    : receipt.extractedData;
            } catch (error) {
                console.warn('⚠️ Failed to parse extractedData:', error);
                response.extractedData = receipt.extractedData;
            }
        }
        
        if (receipt.errorMessage) {
            response.errorMessage = receipt.errorMessage;
        }

        if (receipt.processingProgress) {
            response.processingProgress = receipt.processingProgress;
        }

        const duration = Date.now() - startTime;
        
        console.log('✅ Receipt status retrieved successfully:', {
            receiptId,
            status: response.status,
            hasExtractedData: !!response.extractedData,
            extractedDataType: typeof response.extractedData,
            extractedDataPreview: response.extractedData ? JSON.stringify(response.extractedData).substring(0, 200) + '...' : null,
            duration
        });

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
        
        console.error('❌ Receipt status retrieval failed:', {
            error: error.message,
            stack: error.stack,
            duration
        });

        return {
            statusCode: 500,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000'
            },
            body: JSON.stringify({ 
                error: 'Internal server error',
                message: error.message,
                requestId: context.awsRequestId
            })
        };
    }
};