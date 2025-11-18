const { S3Client, HeadObjectCommand } = require('@aws-sdk/client-s3');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand } = require('@aws-sdk/lib-dynamodb');
const { v4: uuidv4 } = require('uuid');

const s3Client = new S3Client({ region: process.env.AWS_REGION });
const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION });
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const RECEIPT_TABLE_NAME = process.env.RECEIPT_TABLE_NAME || 'intelligent-receipt-processing-dev-receipts';

/**
 * Lambda function to extract metadata from S3 receipt uploads
 * Parses S3 key structure and retrieves file metadata with comprehensive logging
 */
exports.handler = async (event, context) => {
  const correlationId = uuidv4();
  const startTime = Date.now();
  
  try {
    const { bucket, key, eventTime } = event;
    
    console.log('Metadata extraction started', { bucket, key, eventTime, correlationId });
    
    // Validate required parameters
    if (!bucket || !key) {
      throw new Error('Missing required parameters: bucket and key');
    }
    
    // Parse S3 key to extract components
    const keyComponents = parseS3Key(key);
    
    console.log('S3 key parsed successfully', {
      receiptId: keyComponents.receiptId,
      userId: keyComponents.userId,
      filename: keyComponents.filename
    });
    
    // Get file metadata from S3
    const fileMetadata = await getFileMetadata(bucket, key);
    
    // Get OCR preferences from DynamoDB if they exist
    let ocrPreferences = {};
    try {
      const getCommand = new GetCommand({
        TableName: RECEIPT_TABLE_NAME,
        Key: { receiptId: keyComponents.receiptId },
        ProjectionExpression: 'ocrMethod, llmModel'
      });
      
      const ocrResult = await docClient.send(getCommand);
      if (ocrResult.Item) {
        ocrPreferences = {
          ocrMethod: ocrResult.Item.ocrMethod || 'textract-expense',
          llmModel: ocrResult.Item.llmModel
        };
        console.log('OCR preferences retrieved', { receiptId: keyComponents.receiptId, ...ocrPreferences });
      } else {
        ocrPreferences = { ocrMethod: 'textract-expense' };
        console.log('No OCR preferences found, using default', { receiptId: keyComponents.receiptId, ...ocrPreferences });
      }
    } catch (error) {
      console.warn('Failed to retrieve OCR preferences, using defaults', { 
        receiptId: keyComponents.receiptId, 
        error: error.message 
      });
      ocrPreferences = { ocrMethod: 'textract-expense' };
    }

    // Combine parsed key data with file metadata and OCR preferences
    const result = {
      receiptId: keyComponents.receiptId,
      userId: keyComponents.userId,
      filename: keyComponents.filename,
      contentType: fileMetadata.ContentType,
      fileSize: fileMetadata.ContentLength,
      s3Key: key,
      bucket: bucket,
      uploadedAt: eventTime || new Date().toISOString(),
      lastModified: fileMetadata.LastModified?.toISOString(),
      etag: fileMetadata.ETag,
      correlationId,
      ...ocrPreferences // Include OCR method and LLM model
    };
    
    const duration = Date.now() - startTime;
    
    console.log('Metadata extraction completed successfully', {
      receiptId: keyComponents.receiptId,
      fileSize: fileMetadata.ContentLength,
      contentType: fileMetadata.ContentType,
      duration,
      correlationId
    });
    
    return result;
    
  } catch (error) {
    const duration = Date.now() - startTime;
    
    console.error('Metadata extraction failed', {
      error: error.message,
      bucket: event.bucket,
      key: event.key,
      duration,
      correlationId
    });
    
    // Return structured error for Step Functions
    const errorDetails = {
      errorType: 'INTERNAL_ERROR',
      errorMessage: error.message || 'Unknown error',
      correlationId,
      details: {
        bucket: event.bucket,
        key: event.key,
        timestamp: new Date().toISOString(),
        duration
      }
    };
    
    // Throw a proper Error object with structured details
    const stepFunctionError = new Error(JSON.stringify(errorDetails));
    stepFunctionError.name = errorDetails.errorType;
    throw stepFunctionError;
  }
};

/**
 * Parse S3 key to extract user ID, receipt ID, and filename
 * Expected format: {userId}/{receiptId}/{filename}
 */
function parseS3Key(key) {
  if (!key || typeof key !== 'string') {
    throw new Error('Invalid S3 key: key must be a non-empty string');
  }
  
  const keyParts = key.split('/');
  
  if (keyParts.length !== 3) {
    throw new Error(`Invalid S3 key format: expected {userId}/{receiptId}/{filename}, got ${key}`);
  }
  
  const [userId, receiptId, filename] = keyParts;
  
  // Validate each component
  if (!userId || !receiptId || !filename) {
    throw new Error(`Invalid S3 key components: userId=${userId}, receiptId=${receiptId}, filename=${filename}`);
  }
  
  // Validate receiptId format (allow both UUID and receipt-timestamp-random formats)
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const receiptIdRegex = /^receipt-\d+-[a-z0-9]+$/i;
  
  if (!uuidRegex.test(receiptId) && !receiptIdRegex.test(receiptId)) {
    throw new Error(`Invalid receipt ID format: ${receiptId}. Expected UUID or receipt-timestamp-random format.`);
  }
  
  return {
    userId,
    receiptId,
    filename
  };
}

/**
 * Get file metadata from S3 using headObject with enhanced error handling
 */
async function getFileMetadata(bucket, key) {
  try {
    const headObjectParams = {
      Bucket: bucket,
      Key: key
    };
    
    const command = new HeadObjectCommand(headObjectParams);
    const result = await s3Client.send(command);
    
    // Validate file exists and has expected properties
    if (!result.ContentLength || result.ContentLength === 0) {
      throw new Error('File appears to be empty or corrupted');
    }
    
    // Validate content type for receipt images
    const validContentTypes = [
      'image/jpeg',
      'image/jpg', 
      'image/png',
      'image/gif',
      'image/webp',
      'application/pdf'
    ];
    
    if (!validContentTypes.includes(result.ContentType)) {
      console.warn('Unexpected content type detected', {
        contentType: result.ContentType,
        validTypes: validContentTypes,
        bucket,
        key
      });
    }
    
    console.log('S3 metadata retrieved successfully', {
      contentType: result.ContentType,
      contentLength: result.ContentLength,
      lastModified: result.LastModified
    });
    
    return result;
    
  } catch (error) {
    if (error.code === 'NotFound' || error.statusCode === 404) {
      throw new Error(`File not found in S3: ${bucket}/${key}`);
    }
    
    if (error.code === 'Forbidden' || error.statusCode === 403) {
      throw new Error(`Access denied to S3 object: ${bucket}/${key}`);
    }
    
    throw new Error(`Failed to get S3 object metadata: ${error.message}`);
  }
}