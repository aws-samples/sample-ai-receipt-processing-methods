import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { Construct } from 'constructs';
import { EnvironmentConfig } from '../../config/environment-config';

export interface SecurityStackProps {
  environment: string;
  config: EnvironmentConfig;
  receiptBucket: s3.Bucket;
  userTable: dynamodb.Table;
  expenseTable: dynamodb.Table;
  receiptTable: dynamodb.Table;
  kmsKey: kms.Key;
  userPool: cognito.UserPool;
}

export class SecurityStack extends Construct {
  public readonly receiptProcessingRole: iam.Role;
  public readonly expenseManagementRole: iam.Role;
  public readonly userManagementRole: iam.Role;
  public readonly receiptProcessingWorkflowRole: iam.Role;


  constructor(scope: Construct, id: string, props: SecurityStackProps) {
    super(scope, id);

    const { environment, config, receiptBucket, userTable, expenseTable, receiptTable, kmsKey, userPool } = props;

    // Create IAM role for Receipt Processing Lambda with least privilege
    this.receiptProcessingRole = new iam.Role(this, 'ReceiptProcessingRole', {
      roleName: `irp-${environment}-receipt-processing-role-${cdk.Stack.of(this).region}`,
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'IAM role for receipt processing Lambda function with least privilege access',
    });

    // Add custom CloudWatch Logs permissions (replaces AWSLambdaBasicExecutionRole)
    this.receiptProcessingRole.addToPolicy(new iam.PolicyStatement({
      sid: 'CloudWatchLogsAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'logs:CreateLogGroup',
        'logs:CreateLogStream',
        'logs:PutLogEvents',
      ],
      resources: [`arn:aws:logs:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:log-group:/aws/lambda/irp-${environment}-*`],
    }));

    // Receipt Processing specific permissions
    this.receiptProcessingRole.addToPolicy(new iam.PolicyStatement({
      sid: 'S3ReceiptBucketAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        's3:GetObject',
        's3:PutObject',
        's3:DeleteObject',
        's3:GetObjectVersion',
        's3:HeadObject',
        's3:GetBucketLocation',
        's3:ListBucket',
      ],
      resources: [
        receiptBucket.bucketArn,
        `${receiptBucket.bucketArn}/*`,
      ],
    }));

    this.receiptProcessingRole.addToPolicy(new iam.PolicyStatement({
      sid: 'DynamoDBReceiptTableAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'dynamodb:GetItem',
        'dynamodb:PutItem',
        'dynamodb:UpdateItem',
        'dynamodb:Query',
      ],
      resources: [
        receiptTable.tableArn,
        `${receiptTable.tableArn}/index/*`,
      ],
    }));

    this.receiptProcessingRole.addToPolicy(new iam.PolicyStatement({
      sid: 'TextractAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'textract:AnalyzeExpense',
        'textract:StartExpenseAnalysis',
        'textract:GetExpenseAnalysis',
      ],
      resources: ['*'], // Textract doesn't support resource-level permissions
    }));

    // Bedrock Data Automation permissions are now granted in compute-stack.ts with proper scoping

    this.receiptProcessingRole.addToPolicy(new iam.PolicyStatement({
      sid: 'KMSAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'kms:Decrypt',
        'kms:GenerateDataKey',
      ],
      resources: [kmsKey.keyArn],
    }));

    // Add specific permissions for presigned URL generation
    this.receiptProcessingRole.addToPolicy(new iam.PolicyStatement({
      sid: 'S3PresignedUrlAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        's3:PutObjectAcl',
        's3:GetObjectAcl',
      ],
      resources: [`${receiptBucket.bucketArn}/*`],
    }));

    // Create IAM role for Expense Management Lambda
    this.expenseManagementRole = new iam.Role(this, 'ExpenseManagementRole', {
      roleName: `irp-${environment}-expense-management-role-${cdk.Stack.of(this).region}`,
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'IAM role for expense management Lambda function',
    });

    // Add custom CloudWatch Logs permissions (replaces AWSLambdaBasicExecutionRole)
    this.expenseManagementRole.addToPolicy(new iam.PolicyStatement({
      sid: 'CloudWatchLogsAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'logs:CreateLogGroup',
        'logs:CreateLogStream',
        'logs:PutLogEvents',
      ],
      resources: [`arn:aws:logs:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:log-group:/aws/lambda/irp-${environment}-*`],
    }));

    this.expenseManagementRole.addToPolicy(new iam.PolicyStatement({
      sid: 'DynamoDBExpenseTableAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'dynamodb:GetItem',
        'dynamodb:PutItem',
        'dynamodb:UpdateItem',
        'dynamodb:DeleteItem',
        'dynamodb:Query',
        'dynamodb:Scan',
      ],
      resources: [
        expenseTable.tableArn,
        `${expenseTable.tableArn}/index/*`,
      ],
    }));

    this.expenseManagementRole.addToPolicy(new iam.PolicyStatement({
      sid: 'DynamoDBUserTableReadAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'dynamodb:GetItem',
        'dynamodb:Query',
      ],
      resources: [
        userTable.tableArn,
        `${userTable.tableArn}/index/*`,
      ],
    }));

    // Step Functions permissions removed - not used in expense management function (dead code)

    // Create IAM role for User Management Lambda
    this.userManagementRole = new iam.Role(this, 'UserManagementRole', {
      roleName: `irp-${environment}-user-management-role-${cdk.Stack.of(this).region}`,
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'IAM role for user management Lambda function',
    });

    // Add custom CloudWatch Logs permissions (replaces AWSLambdaBasicExecutionRole)
    this.userManagementRole.addToPolicy(new iam.PolicyStatement({
      sid: 'CloudWatchLogsAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'logs:CreateLogGroup',
        'logs:CreateLogStream',
        'logs:PutLogEvents',
      ],
      resources: [`arn:aws:logs:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:log-group:/aws/lambda/irp-${environment}-*`],
    }));

    this.userManagementRole.addToPolicy(new iam.PolicyStatement({
      sid: 'DynamoDBUserTableAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'dynamodb:GetItem',
        'dynamodb:PutItem',
        'dynamodb:UpdateItem',
        'dynamodb:DeleteItem',
        'dynamodb:Query',
        'dynamodb:Scan',
      ],
      resources: [
        userTable.tableArn,
        `${userTable.tableArn}/index/*`,
      ],
    }));

    this.userManagementRole.addToPolicy(new iam.PolicyStatement({
      sid: 'CognitoUserPoolAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'cognito-idp:AdminCreateUser',
        'cognito-idp:AdminUpdateUserAttributes',
        'cognito-idp:AdminDeleteUser',
        'cognito-idp:AdminGetUser',
        'cognito-idp:ListUsers',
      ],
      resources: [userPool.userPoolArn],
    }));

    // Create IAM role for Receipt Processing Workflow (Step Functions)
    this.receiptProcessingWorkflowRole = new iam.Role(this, 'ReceiptProcessingWorkflowRole', {
      roleName: `irp-${environment}-receipt-processing-workflow-role-${cdk.Stack.of(this).region}`,
      assumedBy: new iam.ServicePrincipal('states.amazonaws.com'),
      description: 'IAM role for receipt processing workflow Step Functions',
    });

    this.receiptProcessingWorkflowRole.addToPolicy(new iam.PolicyStatement({
      sid: 'LambdaInvokeAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'lambda:InvokeFunction',
      ],
      resources: [`arn:aws:lambda:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:function:irp-${environment}-*`],
    }));

    this.receiptProcessingWorkflowRole.addToPolicy(new iam.PolicyStatement({
      sid: 'DynamoDBReceiptWorkflowAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'dynamodb:GetItem',
        'dynamodb:PutItem',
        'dynamodb:UpdateItem',
        'dynamodb:Query',
      ],
      resources: [
        receiptTable.tableArn,
        `${receiptTable.tableArn}/index/*`,
      ],
    }));

    this.receiptProcessingWorkflowRole.addToPolicy(new iam.PolicyStatement({
      sid: 'TextractWorkflowAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'textract:AnalyzeExpense',
        'textract:StartExpenseAnalysis',
        'textract:GetExpenseAnalysis',
      ],
      resources: ['*'], // Textract doesn't support resource-level permissions
    }));

    this.receiptProcessingWorkflowRole.addToPolicy(new iam.PolicyStatement({
      sid: 'S3WorkflowAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        's3:GetObject',
        's3:HeadObject',
      ],
      resources: [
        receiptBucket.bucketArn,
        `${receiptBucket.bucketArn}/*`,
      ],
    }));

    this.receiptProcessingWorkflowRole.addToPolicy(new iam.PolicyStatement({
      sid: 'CloudWatchLogsWorkflowAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'logs:CreateLogGroup',
        'logs:CreateLogStream',
        'logs:PutLogEvents',
        'logs:DescribeLogGroups',
        'logs:DescribeLogStreams',
      ],
      resources: [`arn:aws:logs:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:log-group:/aws/stepfunctions/irp-${environment}-*`],
    }));

    this.receiptProcessingWorkflowRole.addToPolicy(new iam.PolicyStatement({
      sid: 'XRayWorkflowAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'xray:PutTraceSegments',
        'xray:PutTelemetryRecords',
        'xray:GetSamplingRules',
        'xray:GetSamplingTargets',
      ],
      resources: ['*'],
    }));

    // Add KMS permissions for DynamoDB encryption
    this.receiptProcessingWorkflowRole.addToPolicy(new iam.PolicyStatement({
      sid: 'KMSWorkflowAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'kms:Decrypt',
        'kms:DescribeKey',
        'kms:GenerateDataKey',
      ],
      resources: [kmsKey.keyArn],
      conditions: {
        StringEquals: {
          'kms:ViaService': [`dynamodb.${cdk.Aws.REGION}.amazonaws.com`],
        },
      },
    }));

    // Add CloudWatch Logs permissions to all roles
    const cloudWatchLogsPolicy = new iam.PolicyStatement({
      sid: 'CloudWatchLogsAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'logs:CreateLogGroup',
        'logs:CreateLogStream',
        'logs:PutLogEvents',
      ],
      resources: [`arn:aws:logs:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:log-group:/aws/lambda/irp-${environment}-*`],
    });

    [
      this.receiptProcessingRole,
      this.expenseManagementRole,
      this.userManagementRole,
    ].forEach(role => {
      role.addToPolicy(cloudWatchLogsPolicy);
    });

    // Add X-Ray tracing permissions for enhanced monitoring
    const xrayPolicy = new iam.PolicyStatement({
      sid: 'XRayTracingAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'xray:PutTraceSegments',
        'xray:PutTelemetryRecords',
      ],
      resources: ['*'],
    });

    [
      this.receiptProcessingRole,
      this.expenseManagementRole,
      this.userManagementRole,
    ].forEach(role => {
      role.addToPolicy(xrayPolicy);
    });

    // Add tags to all resources
    cdk.Tags.of(this).add('Component', 'Security');
    cdk.Tags.of(this).add('Environment', environment);
  }
}