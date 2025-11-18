import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3n from 'aws-cdk-lib/aws-s3-notifications';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as stepfunctions from 'aws-cdk-lib/aws-stepfunctions';
import { Construct } from 'constructs';
import { NagSuppressions } from 'cdk-nag';
import { EnvironmentConfig } from '../../config/environment-config';

export interface StorageStackProps {
  environment: string;
  config: EnvironmentConfig;
  receiptProcessingWorkflowStateMachine?: stepfunctions.StateMachine;
}

export class StorageStack extends Construct {
  public readonly receiptBucket: s3.Bucket;
  public readonly bdaOutputBucket: s3.Bucket;
  public readonly userTable: dynamodb.Table;
  public readonly expenseTable: dynamodb.Table;
  public readonly receiptTable: dynamodb.Table;
  // Workflow table removed for simplified expense processing
  public readonly kmsKey: kms.Key;

  constructor(scope: Construct, id: string, props: StorageStackProps) {
    super(scope, id);

    const { environment, config } = props;

    // Create KMS key for encryption
    this.kmsKey = new kms.Key(this, 'EncryptionKey', {
      description: `IRP ${environment} encryption key`,
      enableKeyRotation: true,
      removalPolicy: environment === 'production' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    // Create bucket notification handler role separately to allow proper resource scoping
    const bucketNotificationRole = new iam.Role(this, 'BucketNotificationRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      inlinePolicies: {
        CloudWatchLogsPolicy: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              sid: 'CloudWatchLogsAccess',
              effect: iam.Effect.ALLOW,
              actions: [
                'logs:CreateLogGroup',
                'logs:CreateLogStream',
                'logs:PutLogEvents',
              ],
              resources: [`arn:aws:logs:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:log-group:/aws/lambda/*`],
            }),
          ],
        }),
      },
    });

    // Create S3 bucket for receipt storage
    this.receiptBucket = new s3.Bucket(this, 'ReceiptBucket', {
      bucketName: `irp-${environment}-receipts-${cdk.Aws.ACCOUNT_ID}-${cdk.Stack.of(this).region}`,
      versioned: config.s3Config.versioning,
      encryption: config.s3Config.encryption ? s3.BucketEncryption.KMS : s3.BucketEncryption.S3_MANAGED,
      encryptionKey: config.s3Config.encryption ? this.kmsKey : undefined,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: environment === 'production' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: environment !== 'production',
      enforceSSL: true, // Enforce SSL/TLS for all requests
      // Intelligent tiering will be configured via lifecycle rules instead
      cors: [
        {
          allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.POST, s3.HttpMethods.PUT],
          allowedOrigins: ['*'], // Will be overridden by updated config
          allowedHeaders: ['*'],
          maxAge: 3000,
        },
      ],
      notificationsHandlerRole: bucketNotificationRole,
    });

    // Add S3 notification permissions scoped to the specific bucket
    bucketNotificationRole.addToPolicy(new iam.PolicyStatement({
      sid: 'S3NotificationAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        's3:GetBucketNotification',
        's3:PutBucketNotification',
      ],
      resources: [this.receiptBucket.bucketArn],
    }));

    // Create a separate bucket for BDA output (without encryption to avoid permission issues)
    this.bdaOutputBucket = new s3.Bucket(this, 'BdaOutputBucket', {
      bucketName: `irp-${environment}-bda-output-${cdk.Aws.ACCOUNT_ID}-${cdk.Stack.of(this).region}`,
      versioned: false,
      encryption: s3.BucketEncryption.S3_MANAGED, // Use S3-managed encryption instead of KMS
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: environment === 'production' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: environment !== 'production',
      enforceSSL: true,
    });

    // Add bucket policy to allow Bedrock Data Automation service access to both buckets
    // Allow BDA to read from receipt bucket - minimal permissions
    this.receiptBucket.addToResourcePolicy(new iam.PolicyStatement({
      sid: 'BedrockDataAutomationReadAccess',
      effect: iam.Effect.ALLOW,
      principals: [
        new iam.ServicePrincipal('bedrock.amazonaws.com'),
      ],
      actions: [
        's3:GetObject',
        's3:GetObjectVersion',
        's3:ListBucket',
        's3:GetBucketLocation',
      ],
      resources: [
        this.receiptBucket.bucketArn,
        `${this.receiptBucket.bucketArn}/*`,
      ],
      conditions: {
        StringEquals: {
          'aws:SourceAccount': cdk.Aws.ACCOUNT_ID,
        },
      },
    }));

    // Allow BDA to write to output bucket - use only valid service principals
    this.bdaOutputBucket.addToResourcePolicy(new iam.PolicyStatement({
      sid: 'BedrockDataAutomationFullAccess',
      effect: iam.Effect.ALLOW,
      principals: [
        new iam.ServicePrincipal('bedrock.amazonaws.com'),
        // Also allow the Lambda execution role to troubleshoot
        new iam.ArnPrincipal(`arn:aws:iam::${cdk.Aws.ACCOUNT_ID}:role/irp-${environment}-receipt-processing-role-${cdk.Stack.of(this).region}`),
      ],
      actions: ['s3:*'],
      resources: [
        this.bdaOutputBucket.bucketArn,
        `${this.bdaOutputBucket.bucketArn}/*`,
      ],
    }));

    // Add lifecycle rules if enabled
    if (config.s3Config.lifecycleRules) {
      this.receiptBucket.addLifecycleRule({
        id: 'DeleteOldVersions',
        noncurrentVersionExpiration: cdk.Duration.days(30),
        abortIncompleteMultipartUploadAfter: cdk.Duration.days(7),
      });

      this.receiptBucket.addLifecycleRule({
        id: 'TransitionToIA',
        transitions: [
          {
            storageClass: s3.StorageClass.INFREQUENT_ACCESS,
            transitionAfter: cdk.Duration.days(30),
          },
          {
            storageClass: s3.StorageClass.GLACIER,
            transitionAfter: cdk.Duration.days(90),
          },
        ],
      });
    }

    // Create DynamoDB tables
    const tableProps = {
      billingMode: config.dynamoDbConfig.billingMode === 'PAY_PER_REQUEST' 
        ? dynamodb.BillingMode.PAY_PER_REQUEST 
        : dynamodb.BillingMode.PROVISIONED,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: config.dynamoDbConfig.pointInTimeRecovery,
      },
      encryption: config.dynamoDbConfig.encryption ? dynamodb.TableEncryption.CUSTOMER_MANAGED : dynamodb.TableEncryption.AWS_MANAGED,
      encryptionKey: config.dynamoDbConfig.encryption ? this.kmsKey : undefined,
      removalPolicy: environment === 'production' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    };

    // Users table
    this.userTable = new dynamodb.Table(this, 'UserTable', {
      ...tableProps,
      tableName: `irp-${environment}-users-${cdk.Stack.of(this).region}`,
      partitionKey: { name: 'userId', type: dynamodb.AttributeType.STRING },
    });

    // Add GSIs to Users table
    this.userTable.addGlobalSecondaryIndex({
      indexName: 'email-index',
      partitionKey: { name: 'email', type: dynamodb.AttributeType.STRING },
    });

    this.userTable.addGlobalSecondaryIndex({
      indexName: 'organization-index',
      partitionKey: { name: 'organizationId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'role', type: dynamodb.AttributeType.STRING },
    });

    // Expenses table
    this.expenseTable = new dynamodb.Table(this, 'ExpenseTable', {
      ...tableProps,
      tableName: `irp-${environment}-expenses-${cdk.Stack.of(this).region}`,
      partitionKey: { name: 'expenseId', type: dynamodb.AttributeType.STRING },
    });

    // Add GSIs to Expenses table
    this.expenseTable.addGlobalSecondaryIndex({
      indexName: 'user-index',
      partitionKey: { name: 'userId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'createdAt', type: dynamodb.AttributeType.STRING },
    });

    this.expenseTable.addGlobalSecondaryIndex({
      indexName: 'status-index',
      partitionKey: { name: 'status', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'submittedAt', type: dynamodb.AttributeType.STRING },
    });

    // Approver index removed - approval functionality not implemented in simplified version

    // Receipts table
    this.receiptTable = new dynamodb.Table(this, 'ReceiptTable', {
      ...tableProps,
      tableName: `irp-${environment}-receipts-${cdk.Stack.of(this).region}`,
      partitionKey: { name: 'receiptId', type: dynamodb.AttributeType.STRING },
    });

    // Add GSIs to Receipts table
    this.receiptTable.addGlobalSecondaryIndex({
      indexName: 'user-index',
      partitionKey: { name: 'userId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'uploadedAt', type: dynamodb.AttributeType.STRING },
    });

    this.receiptTable.addGlobalSecondaryIndex({
      indexName: 'status-index',
      partitionKey: { name: 'status', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'processedAt', type: dynamodb.AttributeType.STRING },
    });

    // Workflows table removed for simplified expense processing

    // Add bucket policy for additional security
    this.receiptBucket.addToResourcePolicy(new iam.PolicyStatement({
      sid: 'DenyInsecureConnections',
      effect: iam.Effect.DENY,
      principals: [new iam.AnyPrincipal()],
      actions: ['s3:*'],
      resources: [
        this.receiptBucket.bucketArn,
        `${this.receiptBucket.bucketArn}/*`,
      ],
      conditions: {
        Bool: {
          'aws:SecureTransport': 'false',
        },
      },
    }));

    this.receiptBucket.addToResourcePolicy(new iam.PolicyStatement({
      sid: 'DenyUnencryptedObjectUploads',
      effect: iam.Effect.DENY,
      principals: [new iam.AnyPrincipal()],
      actions: ['s3:PutObject'],
      resources: [`${this.receiptBucket.bucketArn}/*`],
      conditions: {
        'Null': {
          's3:x-amz-server-side-encryption': 'true',
        },
      },
    }));

    // Add additional security policies
    // Remove the overly restrictive DenyPublicReadAccess policy
    // The bucket already has blockPublicAccess: BLOCK_ALL which is sufficient

    this.receiptBucket.addToResourcePolicy(new iam.PolicyStatement({
      sid: 'RequireSSLRequestsOnly',
      effect: iam.Effect.DENY,
      principals: [new iam.AnyPrincipal()],
      actions: ['s3:*'],
      resources: [
        this.receiptBucket.bucketArn,
        `${this.receiptBucket.bucketArn}/*`,
      ],
      conditions: {
        Bool: {
          'aws:SecureTransport': 'false',
        },
      },
    }));

    // Add tags to all resources
    cdk.Tags.of(this).add('Component', 'Storage');

    // CDK Nag Suppressions for demo limitations
    // S3 Access Logging (S1) - Suppress for cost optimization in demo
    NagSuppressions.addResourceSuppressions(
      this.receiptBucket,
      [
        {
          id: 'AwsSolutions-S1',
          reason: 'S3 server access logs disabled for demo to reduce costs and complexity. Enable in production deployments.',
        },
      ],
      true
    );

    NagSuppressions.addResourceSuppressions(
      this.bdaOutputBucket,
      [
        {
          id: 'AwsSolutions-S1',
          reason: 'S3 server access logs disabled for demo to reduce costs and complexity. Enable in production deployments.',
        },
      ],
      true
    );

    // DynamoDB Point-in-Time Recovery (DDB3) - Suppress for cost optimization in demo
    NagSuppressions.addResourceSuppressions(
      this.userTable,
      [
        {
          id: 'AwsSolutions-DDB3',
          reason: 'DynamoDB point-in-time recovery disabled for demo to reduce costs. Enable in production deployments.',
        },
      ],
      true
    );

    NagSuppressions.addResourceSuppressions(
      this.expenseTable,
      [
        {
          id: 'AwsSolutions-DDB3',
          reason: 'DynamoDB point-in-time recovery disabled for demo to reduce costs. Enable in production deployments.',
        },
      ],
      true
    );

    NagSuppressions.addResourceSuppressions(
      this.receiptTable,
      [
        {
          id: 'AwsSolutions-DDB3',
          reason: 'DynamoDB point-in-time recovery disabled for demo to reduce costs. Enable in production deployments.',
        },
      ],
      true
    );
  }

  public configureS3EventNotifications(receiptProcessingWorkflowStateMachine: stepfunctions.StateMachine, environment: string) {
    // Create custom role for S3 Event Handler (without AWS managed policies)
    const s3EventHandlerRole = new iam.Role(this, 'S3EventHandlerRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'Custom role for S3 event handler Lambda',
      inlinePolicies: {
        CloudWatchLogsPolicy: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              sid: 'CloudWatchLogsAccess',
              effect: iam.Effect.ALLOW,
              actions: [
                'logs:CreateLogGroup',
                'logs:CreateLogStream',
                'logs:PutLogEvents',
              ],
              resources: [`arn:aws:logs:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:log-group:/aws/lambda/irp-${environment}-*`],
            }),
          ],
        }),
      },
    });

    // Create a Lambda function to bridge S3 events to Step Functions
    const s3EventHandler = new lambda.Function(this, 'S3EventHandler', {
      functionName: `irp-${environment}-s3-event-handler-${cdk.Stack.of(this).region}`,
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      role: s3EventHandlerRole,
      code: lambda.Code.fromInline(`
        const { SFNClient, StartExecutionCommand } = require('@aws-sdk/client-sfn');
        
        exports.handler = async (event) => {
          console.log('🔔 S3 Event Bridge Lambda triggered');
          console.log('📋 Event details:', JSON.stringify(event, null, 2));
          console.log('🔧 Environment variables:', {
            STATE_MACHINE_ARN: process.env.STATE_MACHINE_ARN,
            ENVIRONMENT: process.env.ENVIRONMENT,
            AWS_REGION: process.env.AWS_REGION
          });
          
          let processedCount = 0;
          let skippedCount = 0;
          let errorCount = 0;
          
          for (const record of event.Records) {
            console.log('📄 Processing record:', {
              eventName: record.eventName,
              eventSource: record.eventSource,
              eventTime: record.eventTime,
              bucket: record.s3?.bucket?.name,
              key: record.s3?.object?.key,
              size: record.s3?.object?.size
            });
            
            if (record.eventName.startsWith('ObjectCreated')) {
              const key = record.s3.object.key;
              const bucket = record.s3.bucket.name;
              const size = record.s3.object.size;
              
              console.log('✅ ObjectCreated event detected');
              console.log('📁 File details:', { bucket, key, size });
              
              // Validate that this is a receipt file (not a system file)
              if (key.includes('/.') || key.endsWith('/')) {
                console.log('⏭️ Skipping system file:', key);
                skippedCount++;
                continue;
              }
              
              // Parse key to extract user and receipt info
              const keyParts = key.split('/');
              console.log('🔍 Key analysis:', {
                keyParts,
                userId: keyParts[0],
                receiptId: keyParts[1],
                filename: keyParts[2]
              });
              
              // Create deterministic execution name to prevent duplicates
              const executionName = \`receipt-processing-\${keyParts[1]}-\${record.eventTime.replace(/[^0-9]/g, '')}\`;
              const params = {
                stateMachineArn: process.env.STATE_MACHINE_ARN,
                name: executionName,
                input: JSON.stringify({ Records: [record] })
              };
              
              console.log('🚀 Starting Step Functions execution:', {
                executionName,
                stateMachineArn: process.env.STATE_MACHINE_ARN,
                inputSize: JSON.stringify({ Records: [record] }).length
              });
              
              try {
                const startTime = Date.now();
                const sfnClient = new SFNClient({ region: process.env.AWS_REGION });
                const command = new StartExecutionCommand({
                  stateMachineArn: process.env.STATE_MACHINE_ARN,
                  name: executionName,
                  input: JSON.stringify({ Records: [record] })
                });
                const result = await sfnClient.send(command);
                const duration = Date.now() - startTime;
                
                console.log('✅ Step Functions execution started successfully:', {
                  executionArn: result.executionArn,
                  startDate: result.startDate,
                  duration: \`\${duration}ms\`
                });
                
                processedCount++;
              } catch (error) {
                console.error('❌ Failed to start Step Functions execution:', {
                  error: error.message,
                  code: error.code,
                  statusCode: error.statusCode,
                  requestId: error.requestId,
                  executionName,
                  stateMachineArn: process.env.STATE_MACHINE_ARN
                });
                console.error('📋 Full error details:', error);
                console.error('📄 Event record that failed:', JSON.stringify(record, null, 2));
                
                errorCount++;
                // Don't throw error to prevent S3 event retry loops
              }
            } else {
              console.log('⏭️ Skipping non-ObjectCreated event:', record.eventName);
              skippedCount++;
            }
          }
          
          console.log('📊 Processing summary:', {
            totalRecords: event.Records.length,
            processed: processedCount,
            skipped: skippedCount,
            errors: errorCount
          });
          
          if (errorCount > 0) {
            console.warn('⚠️ Some records failed to process, but not throwing to prevent retry loops');
          }
          
          console.log('🏁 S3 Event Bridge Lambda completed');
        };
      `),
      environment: {
        STATE_MACHINE_ARN: receiptProcessingWorkflowStateMachine.stateMachineArn,
        ENVIRONMENT: environment,
      },
      timeout: cdk.Duration.seconds(30),
      description: 'Bridges S3 events to Step Functions for receipt processing',
    });

    // Grant the Lambda function permission to start Step Functions executions
    receiptProcessingWorkflowStateMachine.grantStartExecution(s3EventHandler);

    // Configure S3 event notification to trigger the handler Lambda function
    this.receiptBucket.addEventNotification(
      s3.EventType.OBJECT_CREATED,
      new s3n.LambdaDestination(s3EventHandler)
      // No prefix filter - process all uploaded files since they're all receipts
    );
  }
}