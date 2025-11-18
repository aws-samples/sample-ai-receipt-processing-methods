import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { NagSuppressions } from 'cdk-nag';
import { EnvironmentConfig } from '../config/environment-config';
import { StorageStack } from './stacks/storage-stack';
import { AuthenticationStack } from './stacks/authentication-stack';
import { SecurityStack } from './stacks/security-stack';
import { ApiStack } from './stacks/api-stack';
import { ComputeStack } from './stacks/compute-stack';
import { MonitoringStack } from './stacks/monitoring-stack';
import { FrontendStack } from './stacks/frontend-stack';

export interface IntelligentReceiptProcessingStackProps extends cdk.StackProps {
  environment: string;
  config: EnvironmentConfig;
}

export class IntelligentReceiptProcessingStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: IntelligentReceiptProcessingStackProps) {
    super(scope, id, props);

    const { environment, config } = props;

    // Create storage resources (S3, DynamoDB) - will be updated with CORS later
    const storageStack = new StorageStack(this, 'Storage', {
      environment,
      config,
    });

    // Create authentication resources (Cognito)
    const authStack = new AuthenticationStack(this, 'Authentication', {
      environment,
      config,
    });

    // Create security resources (IAM roles with least privilege)
    const securityStack = new SecurityStack(this, 'Security', {
      environment,
      config,
      receiptBucket: storageStack.receiptBucket,
      userTable: storageStack.userTable,
      expenseTable: storageStack.expenseTable,
      receiptTable: storageStack.receiptTable,
      kmsKey: storageStack.kmsKey,
      userPool: authStack.userPool,
    });

    // Create compute resources (Lambda functions) with security roles
    const computeStack = new ComputeStack(this, 'Compute', {
      environment,
      config,
      receiptBucket: storageStack.receiptBucket,
      bdaOutputBucket: storageStack.bdaOutputBucket,
      userTable: storageStack.userTable,
      expenseTable: storageStack.expenseTable,
      receiptTable: storageStack.receiptTable,
      userPool: authStack.userPool,
      receiptProcessingRole: securityStack.receiptProcessingRole,
      expenseManagementRole: securityStack.expenseManagementRole,
      userManagementRole: securityStack.userManagementRole,
      receiptProcessingWorkflowRole: securityStack.receiptProcessingWorkflowRole,
    });

    // Configure S3 event notifications to trigger Step Functions
    storageStack.configureS3EventNotifications(computeStack.receiptProcessingWorkflowStateMachine, environment);

    // Create frontend hosting infrastructure first (with placeholder API URL)
    const frontendConstruct = new FrontendStack(this, 'Frontend', {
      environment,
      config,
      apiGatewayUrl: 'https://placeholder.execute-api.us-east-1.amazonaws.com/dev',
      userPoolId: authStack.userPool.userPoolId,
      userPoolClientId: authStack.userPoolClient.userPoolClientId,
      identityPoolId: authStack.identityPool.ref,
    });

    // Update config to include CloudFront domain in CORS origins
    // This happens automatically - no manual redeployment needed!
    const corsOrigins = [
      `https://${frontendConstruct.distribution.distributionDomainName}`,
      'http://localhost:3000',
      'http://localhost:5173',
    ];

    // Update Lambda functions with CloudFront domain for CORS
    const cloudfrontDomain = `https://${frontendConstruct.distribution.distributionDomainName}`;
    computeStack.receiptProcessingFunction.addEnvironment('CLOUDFRONT_DOMAIN', cloudfrontDomain);
    computeStack.receiptPresignedUrlFunction.addEnvironment('CLOUDFRONT_DOMAIN', cloudfrontDomain);
    computeStack.receiptStatusFunction.addEnvironment('CLOUDFRONT_DOMAIN', cloudfrontDomain);
    computeStack.expenseManagementFunction.addEnvironment('CLOUDFRONT_DOMAIN', cloudfrontDomain);
    computeStack.userManagementFunction.addEnvironment('CLOUDFRONT_DOMAIN', cloudfrontDomain);

    const updatedConfig = {
      ...config,
      apiGatewayConfig: {
        ...config.apiGatewayConfig,
        cors: {
          ...config.apiGatewayConfig.cors,
          allowOrigins: corsOrigins
        },
      },
    };

    // Create API Gateway with CloudFront domain already in CORS
    const apiStack = new ApiStack(this, 'Api', {
      environment,
      config: updatedConfig,
      userPool: authStack.userPool,
      userPoolClient: authStack.userPoolClient,
      receiptProcessingFunction: computeStack.receiptProcessingFunction,
      receiptPresignedUrlFunction: computeStack.receiptPresignedUrlFunction,
      receiptStatusFunction: computeStack.receiptStatusFunction,
      expenseManagementFunction: computeStack.expenseManagementFunction,
      userManagementFunction: computeStack.userManagementFunction,
    });



    // Update frontend configuration with actual API Gateway URL
    const updateFrontendConfig = new cdk.custom_resources.AwsCustomResource(this, 'UpdateFrontendConfig', {
      onCreate: {
        service: 'S3',
        action: 'putObject',
        parameters: {
          Bucket: frontendConstruct.websiteBucket.bucketName,
          Key: 'config.js',
          Body: `window.AWS_CONFIG = ${JSON.stringify({
            apiUrl: apiStack.api.url,
            region: this.region,
            userPoolId: authStack.userPool.userPoolId,
            userPoolClientId: authStack.userPoolClient.userPoolClientId,
            identityPoolId: authStack.identityPool.ref,
            cognitoDomain: authStack.userPoolDomain ? `https://${authStack.userPoolDomain.domainName}.auth.${this.region}.amazoncognito.com` : '',
            environment: environment,
            features: {
              performanceMonitoring: environment === 'production',
              offlineSupport: true,
              pushNotifications: environment !== 'dev',
              analytics: environment === 'production',
              errorReporting: true,
            },
            performance: {
              apiTimeout: 30000,
              cacheTimeout: 300000,
              retryAttempts: 3,
              enableServiceWorker: true,
            },
            ui: {
              theme: 'modern',
              animations: true,
              hapticFeedback: true,
              darkMode: true,
            },
          })};`,
          ContentType: 'application/javascript',
        },
        physicalResourceId: cdk.custom_resources.PhysicalResourceId.of('update-frontend-config'),
      },
      onUpdate: {
        service: 'S3',
        action: 'putObject',
        parameters: {
          Bucket: frontendConstruct.websiteBucket.bucketName,
          Key: 'config.js',
          Body: `window.AWS_CONFIG = ${JSON.stringify({
            apiUrl: apiStack.api.url,
            region: this.region,
            userPoolId: authStack.userPool.userPoolId,
            userPoolClientId: authStack.userPoolClient.userPoolClientId,
            identityPoolId: authStack.identityPool.ref,
            cognitoDomain: authStack.userPoolDomain ? `https://${authStack.userPoolDomain.domainName}.auth.${this.region}.amazoncognito.com` : '',
            environment: environment,
            features: {
              performanceMonitoring: environment === 'production',
              offlineSupport: true,
              pushNotifications: environment !== 'dev',
              analytics: environment === 'production',
              errorReporting: true,
            },
            performance: {
              apiTimeout: 30000,
              cacheTimeout: 300000,
              retryAttempts: 3,
              enableServiceWorker: true,
            },
            ui: {
              theme: 'modern',
              animations: true,
              hapticFeedback: true,
              darkMode: true,
            },
          })};`,
          ContentType: 'application/javascript',
        },
        physicalResourceId: cdk.custom_resources.PhysicalResourceId.of('update-frontend-config'),
      },
      policy: cdk.custom_resources.AwsCustomResourcePolicy.fromSdkCalls({
        resources: [frontendConstruct.websiteBucket.bucketArn + '/*'],
      }),
    });

    // Ensure the config update runs after both API and frontend are created
    updateFrontendConfig.node.addDependency(apiStack);
    updateFrontendConfig.node.addDependency(frontendConstruct);

    // Update Cognito User Pool Client with CloudFront URL
    const updateCognitoClient = new cdk.custom_resources.AwsCustomResource(this, 'UpdateCognitoClient', {
      onCreate: {
        service: 'CognitoIdentityServiceProvider',
        action: 'updateUserPoolClient',
        parameters: {
          UserPoolId: authStack.userPool.userPoolId,
          ClientId: authStack.userPoolClient.userPoolClientId,
          CallbackURLs: [frontendConstruct.websiteUrl],
          LogoutURLs: [frontendConstruct.websiteUrl],
          AllowedOAuthFlows: ['code'],
          AllowedOAuthScopes: ['email', 'openid', 'profile'],
          AllowedOAuthFlowsUserPoolClient: true,
          SupportedIdentityProviders: ['COGNITO'],
        },
        physicalResourceId: cdk.custom_resources.PhysicalResourceId.of('update-cognito-client'),
      },
      onUpdate: {
        service: 'CognitoIdentityServiceProvider',
        action: 'updateUserPoolClient',
        parameters: {
          UserPoolId: authStack.userPool.userPoolId,
          ClientId: authStack.userPoolClient.userPoolClientId,
          CallbackURLs: [frontendConstruct.websiteUrl],
          LogoutURLs: [frontendConstruct.websiteUrl],
          AllowedOAuthFlows: ['code'],
          AllowedOAuthScopes: ['email', 'openid', 'profile'],
          AllowedOAuthFlowsUserPoolClient: true,
          SupportedIdentityProviders: ['COGNITO'],
        },
        physicalResourceId: cdk.custom_resources.PhysicalResourceId.of('update-cognito-client'),
      },
      policy: cdk.custom_resources.AwsCustomResourcePolicy.fromSdkCalls({
        resources: cdk.custom_resources.AwsCustomResourcePolicy.ANY_RESOURCE,
      }),
    });

    // Ensure the custom resource runs after the frontend is created
    updateCognitoClient.node.addDependency(frontendConstruct);

    // Update S3 CORS configuration to include the CloudFront domain
    const updateS3Cors = new cdk.custom_resources.AwsCustomResource(this, 'UpdateS3Cors', {
      onCreate: {
        service: 'S3',
        action: 'putBucketCors',
        parameters: {
          Bucket: storageStack.receiptBucket.bucketName,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedMethods: ['GET', 'POST', 'PUT'],
                AllowedOrigins: corsOrigins,
                AllowedHeaders: ['*'],
                MaxAgeSeconds: 3000,
              },
            ],
          },
        },
        physicalResourceId: cdk.custom_resources.PhysicalResourceId.of('update-s3-cors'),
      },
      onUpdate: {
        service: 'S3',
        action: 'putBucketCors',
        parameters: {
          Bucket: storageStack.receiptBucket.bucketName,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedMethods: ['GET', 'POST', 'PUT'],
                AllowedOrigins: corsOrigins,
                AllowedHeaders: ['*'],
                MaxAgeSeconds: 3000,
              },
            ],
          },
        },
        physicalResourceId: cdk.custom_resources.PhysicalResourceId.of('update-s3-cors'),
      },
      policy: cdk.custom_resources.AwsCustomResourcePolicy.fromSdkCalls({
        resources: [storageStack.receiptBucket.bucketArn],
      }),
    });

    // Ensure S3 CORS update runs after frontend is created
    updateS3Cors.node.addDependency(frontendConstruct);

    // Output important resource ARNs and URLs
    new cdk.CfnOutput(this, 'UserPoolId', {
      value: authStack.userPool.userPoolId,
      description: 'Cognito User Pool ID',
    });

    new cdk.CfnOutput(this, 'UserPoolClientId', {
      value: authStack.userPoolClient.userPoolClientId,
      description: 'Cognito User Pool Client ID',
    });

    new cdk.CfnOutput(this, 'UserPoolDomain', {
      value: authStack.userPoolDomain?.domainName || 'Not configured',
      description: 'Cognito User Pool Domain',
    });

    new cdk.CfnOutput(this, 'IdentityPoolId', {
      value: authStack.identityPool.ref,
      description: 'Cognito Identity Pool ID',
    });

    new cdk.CfnOutput(this, 'ApiGatewayUrl', {
      value: apiStack.api.url,
      description: 'API Gateway URL',
    });

    new cdk.CfnOutput(this, 'ReceiptBucketName', {
      value: storageStack.receiptBucket.bucketName,
      description: 'S3 Bucket for receipt storage',
    });

    new cdk.CfnOutput(this, 'Region', {
      value: this.region,
      description: 'AWS Region',
    });



    new cdk.CfnOutput(this, 'WebsiteUrl', {
      value: frontendConstruct.websiteUrl,
      description: 'Frontend Website URL',
    });

    new cdk.CfnOutput(this, 'CloudFrontDistributionId', {
      value: frontendConstruct.distribution.distributionId,
      description: 'CloudFront Distribution ID',
    });

    new cdk.CfnOutput(this, 'ReceiptProcessingWorkflowArn', {
      value: computeStack.receiptProcessingWorkflowStateMachine.stateMachineArn,
      description: 'Receipt Processing Step Functions Workflow ARN',
    });

    // Apply CDK Nag suppressions for justified wildcards and CDK-managed resources
    this.applyNagSuppressions(securityStack, storageStack, authStack);
  }

  private applyNagSuppressions(
    securityStack: SecurityStack,
    storageStack: StorageStack,
    authStack: AuthenticationStack
  ) {
    // Suppress CDK-managed resources that we cannot modify
    // Note: Stack name in paths will be 'ai-receipt-processing-demo-stack' after deployment
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Storage/BucketNotificationRole/Resource',
      [
        {
          id: 'AwsSolutions-IAM4',
          reason: 'CDK BucketNotifications construct manages this role automatically',
        },
      ]
    );

    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Custom::CDKBucketDeployment8693BB64968944B69AAFB0CC9EB8756C1024MiB/ServiceRole/Resource',
      [
        {
          id: 'AwsSolutions-IAM4',
          reason: 'CDK BucketDeployment custom resource requires AWSLambdaBasicExecutionRole',
        },
      ]
    );

    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/AWS679f53fac002430cb0da5b7982bd2287/ServiceRole/Resource',
      [
        {
          id: 'AwsSolutions-IAM4',
          reason: 'CDK custom resource provider requires AWSLambdaBasicExecutionRole',
        },
      ]
    );

    // Suppress API Gateway CloudWatch role - required for API Gateway logging
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Api/Api/CloudWatchRole/Resource',
      [
        {
          id: 'AwsSolutions-IAM4',
          reason: 'API Gateway CloudWatch role requires AWS managed policy AmazonAPIGatewayPushToCloudWatchLogs for logging functionality. This is a service-level role managed by AWS.',
          appliesTo: ['Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AmazonAPIGatewayPushToCloudWatchLogs'],
        },
      ]
    );

    // Suppress justified IAM5 wildcards with evidence
    
    // CloudWatch Logs wildcards - Lambda functions need to create log groups dynamically
    const logWildcardReason = 'Lambda functions require wildcard permissions to create and write to CloudWatch Logs groups dynamically';
    
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Storage/S3EventHandlerRole/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: logWildcardReason,
          appliesTo: ['Resource::arn:aws:logs:<AWS::Region>:<AWS::AccountId>:log-group:/aws/lambda/irp-demo-*'],
        },
      ]
    );

    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Security/ReceiptProcessingRole/DefaultPolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: logWildcardReason,
          appliesTo: ['Resource::arn:aws:logs:<AWS::Region>:<AWS::AccountId>:log-group:/aws/lambda/irp-demo-*'],
        },
      ]
    );

    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Security/ExpenseManagementRole/DefaultPolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: logWildcardReason,
          appliesTo: ['Resource::arn:aws:logs:<AWS::Region>:<AWS::AccountId>:log-group:/aws/lambda/irp-demo-*'],
        },
      ]
    );

    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Security/UserManagementRole/DefaultPolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: logWildcardReason,
          appliesTo: ['Resource::arn:aws:logs:<AWS::Region>:<AWS::AccountId>:log-group:/aws/lambda/irp-demo-*'],
        },
      ]
    );

    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Storage/BucketNotificationRole/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: logWildcardReason,
          appliesTo: ['Resource::arn:aws:logs:<AWS::Region>:<AWS::AccountId>:log-group:/aws/lambda/*'],
        },
      ]
    );

    // CDK-managed DefaultPolicy wildcards
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Storage/BucketNotificationRole/DefaultPolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: 'CDK BucketNotifications construct adds wildcard permissions automatically',
          appliesTo: ['Resource::*'],
        },
      ]
    );

    // Cognito SMS role wildcard
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Authentication/UserPool/smsRole/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: 'Cognito SMS role requires wildcard to send SMS to any phone number',
          appliesTo: ['Resource::*'],
        },
      ]
    );

    // S3 bucket object wildcards - required for object-level operations
    const s3ObjectReason = 'S3 object-level operations (GetObject, PutObject, DeleteObject) require wildcard on bucket objects';
    const s3ActionReason = 'Standard S3 bucket grant patterns from CDK require action wildcards for related operations';
    const dynamoIndexReason = 'DynamoDB tables have multiple GSIs and queries require wildcard access to all indexes';
    const kmsActionReason = 'KMS encryption operations require action wildcards for various key operation types';
    const xrayReason = 'X-Ray tracing does not support resource-level permissions';
    const textractReason = 'Textract does not support resource-level permissions';

    // ReceiptProcessingRole suppressions
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Security/ReceiptProcessingRole/DefaultPolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: s3ObjectReason,
          appliesTo: [
            'Resource::<StorageReceiptBucket08AEFF80.Arn>/*',
            'Resource::<StorageBdaOutputBucket32AF3B91.Arn>/*',
          ],
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: dynamoIndexReason,
          appliesTo: [
            'Resource::<StorageReceiptTable8AA39233.Arn>/index/*',
            'Resource::<StorageExpenseTable1A149846.Arn>/index/*',
            'Resource::<StorageUserTableFE2C97D8.Arn>/index/*',
          ],
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: s3ActionReason,
          appliesTo: [
            'Action::s3:Abort*',
            'Action::s3:DeleteObject*',
            'Action::s3:GetBucket*',
            'Action::s3:GetObject*',
            'Action::s3:List*',
          ],
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: kmsActionReason,
          appliesTo: ['Action::kms:GenerateDataKey*', 'Action::kms:ReEncrypt*'],
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: textractReason,
          appliesTo: ['Resource::*'],
        },
      ]
    );

    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Compute/BedrockDataAutomationPolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: 'Bedrock Data Automation requires region wildcard for profile and invocation ARNs as Lambda may run in different regions',
          appliesTo: [
            { regex: '/^Resource::arn:aws:bedrock:\\*:.*:data-automation-profile\\/us\\.data-automation-v1$/' },
            { regex: '/^Resource::arn:aws:bedrock:\\*:.*:data-automation-invocation\\/\\*$/' },
          ],
        },
      ]
    );

    // ExpenseManagementRole suppressions
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Security/ExpenseManagementRole/DefaultPolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: dynamoIndexReason,
          appliesTo: [
            'Resource::<StorageExpenseTable1A149846.Arn>/index/*',
            'Resource::<StorageUserTableFE2C97D8.Arn>/index/*',
            'Resource::<StorageReceiptTable8AA39233.Arn>/index/*',
          ],
        },

        {
          id: 'AwsSolutions-IAM5',
          reason: kmsActionReason,
          appliesTo: ['Action::kms:GenerateDataKey*', 'Action::kms:ReEncrypt*'],
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: xrayReason,
          appliesTo: ['Resource::*'],
        },
      ]
    );

    // UserManagementRole suppressions
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Security/UserManagementRole/DefaultPolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: dynamoIndexReason,
          appliesTo: [
            'Resource::<StorageUserTableFE2C97D8.Arn>/index/*',
            'Resource::<StorageExpenseTable1A149846.Arn>/index/*',
            'Resource::<StorageReceiptTable8AA39233.Arn>/index/*',
          ],
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: kmsActionReason,
          appliesTo: ['Action::kms:GenerateDataKey*', 'Action::kms:ReEncrypt*'],
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: xrayReason,
          appliesTo: ['Resource::*'],
        },
      ]
    );

    // ReceiptProcessingWorkflowRole suppressions
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Security/ReceiptProcessingWorkflowRole/DefaultPolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: 'Step Functions needs to invoke multiple Lambda functions dynamically',
          appliesTo: ['Resource::arn:aws:lambda:<AWS::Region>:<AWS::AccountId>:function:irp-demo-*'],
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: dynamoIndexReason,
          appliesTo: ['Resource::<StorageReceiptTable8AA39233.Arn>/index/*'],
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: s3ObjectReason,
          appliesTo: ['Resource::<StorageReceiptBucket08AEFF80.Arn>/*'],
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: 'Step Functions workflow logging requires wildcard',
          appliesTo: ['Resource::arn:aws:logs:<AWS::Region>:<AWS::AccountId>:log-group:/aws/stepfunctions/irp-demo-*'],
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: xrayReason,
          appliesTo: ['Resource::*'],
        },
      ]
    );

    // CDK BucketDeployment custom resource suppressions
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/Custom::CDKBucketDeployment8693BB64968944B69AAFB0CC9EB8756C1024MiB/ServiceRole/DefaultPolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: 'CDK BucketDeployment requires access to CDK assets bucket and frontend bucket',
          appliesTo: [
            'Action::s3:Abort*',
            'Action::s3:DeleteObject*',
            'Action::s3:GetBucket*',
            'Action::s3:GetObject*',
            'Action::s3:List*',
            { regex: '/^Resource::arn:aws:s3:::cdk-hnb659fds-assets-.*\\/\\*$/' },
            'Resource::<FrontendWebsiteBucket77B0E915.Arn>/*',
            'Resource::*',
          ],
        },
      ]
    );

    // CDK custom resource provider suppressions - DefaultPolicy may not exist in all cases

    // UpdateCognitoClient custom resource suppressions
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/UpdateCognitoClient/CustomResourcePolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: 'Custom resource for updating Cognito client configuration',
          appliesTo: ['Resource::*'],
        },
      ]
    );

    // UpdateFrontendConfig custom resource suppressions
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      '/ai-receipt-processing-demo-stack/UpdateFrontendConfig/CustomResourcePolicy/Resource',
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: 'Custom resource for updating frontend configuration requires S3 bucket access',
          appliesTo: ['Resource::*', 'Resource::<FrontendWebsiteBucket77B0E915.Arn>/*'],
        },
      ]
    );
  }
}
