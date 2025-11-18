import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as stepfunctions from 'aws-cdk-lib/aws-stepfunctions';
import * as sfnTasks from 'aws-cdk-lib/aws-stepfunctions-tasks';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as bedrock from 'aws-cdk-lib/aws-bedrock';
import { Construct } from 'constructs';
import * as path from 'path';
import * as fs from 'fs';
import { execSync } from 'child_process';
import { EnvironmentConfig } from '../../config/environment-config';

export interface ComputeStackProps {
  environment: string;
  config: EnvironmentConfig;
  receiptBucket: s3.Bucket;
  bdaOutputBucket: s3.Bucket;
  userTable: dynamodb.Table;
  expenseTable: dynamodb.Table;
  receiptTable: dynamodb.Table;
  // Workflow table removed for simplified expense processing
  userPool: cognito.UserPool;
  // Security roles
  receiptProcessingRole: iam.Role;
  expenseManagementRole: iam.Role;
  userManagementRole: iam.Role;
  // Approval workflow role removed for simplified expense processing
  receiptProcessingWorkflowRole: iam.Role;

}

export class ComputeStack extends Construct {
  public readonly receiptProcessingFunction: lambda.Function;
  public readonly receiptPresignedUrlFunction: lambda.Function;
  public readonly receiptStatusFunction: lambda.Function;
  public readonly receiptMetadataExtractorFunction: lambda.Function;
  public readonly receiptOcrPythonFunction: lambda.Function;
  public readonly receiptOcrTextractDocumentFunction: lambda.Function;
  public readonly receiptOcrBdaFunction: lambda.Function;
  public readonly receiptOcrLlmFunction: lambda.Function;

  public readonly expenseManagementFunction: lambda.Function;
  public readonly userManagementFunction: lambda.Function;
  // Approval workflow state machine removed for simplified expense processing
  public readonly receiptProcessingWorkflowStateMachine!: stepfunctions.StateMachine;
  
  private readonly bdaProject: bedrock.CfnDataAutomationProject;

  constructor(scope: Construct, id: string, props: ComputeStackProps) {
    super(scope, id);

    const { 
      environment, 
      config, 
      receiptBucket, 
      bdaOutputBucket,
      userTable, 
      expenseTable, 
      receiptTable, 
      userPool,
      receiptProcessingRole,
      expenseManagementRole,
      userManagementRole,
      receiptProcessingWorkflowRole,

    } = props;

    // Nova models use system-defined cross-region inference profiles
    // No need to create application inference profiles - they're already available

    // Create custom expense receipt blueprint
    const expenseReceiptBlueprint = new bedrock.CfnBlueprint(this, 'ExpenseReceiptBlueprint', {
      blueprintName: `irp-${environment}-expense-receipt-${cdk.Stack.of(this).region}`,
      type: 'DOCUMENT',
      schema: {
        class: 'Expense',
        description: 'Blueprint for extracting expense data from receipts',
        properties: {
          vendorName: {
            type: 'string',
            inferenceType: 'explicit',
            instruction: 'Identify the Vendor Name from the receipt'
          },
          totalAmount: {
            type: 'number',
            inferenceType: 'explicit',
            instruction: 'Identify the total amount of the receipt without currency'
          },
          receiptDate: {
            type: 'string',
            inferenceType: 'explicit',
            instruction: 'Identify the date of the expense from the receipt and format it as YYYY-MM-DD'
          },
          currency: {
            type: 'string',
            inferenceType: 'explicit',
            instruction: 'Identify the Currency of the expense. It could be in a Currency symbol or 3 letter code like USD, EUR, GBP. Please return currency in 3 letter currency code.'
          },
          category: {
            type: 'string',
            inferenceType: 'explicit',
            instruction: "evaluate and return one of the categories - 'travel', 'accommodation', 'meals', 'other'"
          },
          title: {
            type: 'string',
            inferenceType: 'inferred',
            instruction: 'Generate a professional expense title (max 5 words) in format: "[Vendor] [Category]". Use the vendor name and expense type. Examples: "Uber Transportation", "Starbucks Meals", "Delta Airlines Travel", "Office Depot Supplies". Be specific and business-appropriate.'
          },
          description: {
            type: 'string',
            inferenceType: 'inferred',
            instruction: 'create a one liner description about the expense'
          }
        }
      },
      tags: [
        { key: 'Environment', value: environment },
        { key: 'Project', value: 'IntelligentReceiptProcessing' },
        { key: 'ManagedBy', value: 'CDK' }
      ]
    });

    // Create Bedrock Data Automation Project with custom expense receipt blueprint
    this.bdaProject = new bedrock.CfnDataAutomationProject(this, 'BdaProject', {
      projectName: `irp-${environment}-receipt-processing-project-${cdk.Stack.of(this).region}`,
      projectDescription: 'Data automation project for receipt processing with custom expense blueprint',
      standardOutputConfiguration: {
        image: {
          extraction: {
            category: {
              state: 'ENABLED',  // Minimal text detection required by BDA
              types: ['TEXT_DETECTION']
            },
            boundingBox: {
              state: 'DISABLED'  // Disabled - not needed for expense processing
            }
          },
          generativeField: {
            state: 'DISABLED'  // Disabled - using custom blueprint for structured data
          }
        }
      },
      customOutputConfiguration: {
        blueprints: [
          {
            blueprintArn: expenseReceiptBlueprint.attrBlueprintArn,
            blueprintStage: expenseReceiptBlueprint.attrBlueprintStage
          }
        ]
      }
    });

    // Ensure blueprint is created before project
    this.bdaProject.addDependency(expenseReceiptBlueprint);

    // Export blueprint ARN for reference
    new cdk.CfnOutput(this, 'ExpenseReceiptBlueprintArn', {
      value: expenseReceiptBlueprint.attrBlueprintArn,
      description: 'ARN of the custom expense receipt blueprint',
      exportName: `${environment}-expense-receipt-blueprint-arn`
    });

    // Export BDA project ARN for Lambda functions
    new cdk.CfnOutput(this, 'BdaProjectArn', {
      value: this.bdaProject.attrProjectArn,
      description: 'ARN of the BDA project for receipt processing',
      exportName: `${environment}-bda-project-arn`
    });

    // Common environment variables for all Lambda functions
    const commonEnvironment = {
      ENVIRONMENT: environment,
      REGION: cdk.Aws.REGION,
      USER_TABLE_NAME: userTable.tableName,
      EXPENSE_TABLE_NAME: expenseTable.tableName,
      RECEIPT_TABLE_NAME: receiptTable.tableName,
      // Workflow table removed for simplified expense processing
      RECEIPT_BUCKET_NAME: receiptBucket.bucketName,
      BDA_OUTPUT_BUCKET_NAME: bdaOutputBucket.bucketName,
      USER_POOL_ID: userPool.userPoolId,
      COGNITO_USER_POOL_ID: userPool.userPoolId, // For token verification
      // Bedrock Data Automation configuration
      BDA_PROJECT_ARN: this.bdaProject.attrProjectArn,
      // System-defined inference profile IDs for Nova models
      NOVA_PREMIERE_PROFILE_ID: 'us.amazon.nova-premier-v1:0',
      NOVA_PRO_PROFILE_ID: 'us.amazon.nova-pro-v1:0',
      NOVA_LITE_PROFILE_ID: 'us.amazon.nova-lite-v1:0',
    };

    // Common Lambda function properties
    const commonLambdaProps = {
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(config.lambdaConfig.timeout),
      memorySize: config.lambdaConfig.memorySize,
      environment: commonEnvironment,
      tracing: lambda.Tracing.ACTIVE,
      reservedConcurrentExecutions: config.lambdaConfig.reservedConcurrency,
    };

    // Helper function to create bundled Lambda code with shared modules
    const createBundledLambdaCode = (lambdaPath: string): lambda.AssetCode => {
      return lambda.Code.fromAsset(lambdaPath, {
        bundling: {
          image: lambda.Runtime.NODEJS_22_X.bundlingImage,
          command: [
            'bash', '-c',
            'echo "Docker bundling should not be used - local bundling failed" && exit 1'
          ],
          local: {
            tryBundle: (outputDir: string) => {
              try {
                console.log(`🔧 Bundling Lambda function: ${lambdaPath}`);
                
                // Ensure output directory exists and is clean
                if (fs.existsSync(outputDir)) {
                  execSync(`rm -rf "${outputDir}"/*`);
                } else {
                  fs.mkdirSync(outputDir, { recursive: true });
                }
                
                // Copy Lambda function files
                const sourcePath = path.resolve(__dirname, '../../../', lambdaPath);
                console.log(`📂 Copying from: ${sourcePath}`);
                console.log(`📂 Copying to: ${outputDir}`);
                
                if (!fs.existsSync(sourcePath)) {
                  throw new Error(`Source path does not exist: ${sourcePath}`);
                }
                
                execSync(`cp -r "${sourcePath}"/* "${outputDir}"/`, { stdio: 'inherit' });
                
                // Copy shared modules to the correct location
                const sharedPath = path.resolve(__dirname, '../../../src/shared');
                const sharedDestination = path.join(outputDir, 'shared');
                
                // Also copy to root level for easier imports
                const sharedRootDestination = outputDir;
                
                console.log(`📂 Copying shared modules from: ${sharedPath}`);
                console.log(`📂 Copying shared modules to: ${sharedDestination}`);
                
                if (fs.existsSync(sharedPath)) {
                  // Copy shared modules to both locations for maximum compatibility
                  execSync(`cp -r "${sharedPath}" "${sharedDestination}"`, { stdio: 'inherit' });
                  console.log(`✅ Copied shared modules to ${sharedDestination}`);
                  
                  // Also copy individual shared files to root for direct import
                  execSync(`cp -r "${sharedPath}"/* "${sharedRootDestination}"/`, { stdio: 'inherit' });
                  console.log(`✅ Copied shared files to root: ${sharedRootDestination}`);
                } else {
                  throw new Error(`Shared modules path does not exist: ${sharedPath}`);
                }
                
                // Install dependencies if package.json exists
                const packageJsonPath = path.join(outputDir, 'package.json');
                if (fs.existsSync(packageJsonPath)) {
                  console.log(`📦 Installing dependencies for ${lambdaPath}`);
                  execSync('npm install --production', { 
                    cwd: outputDir,
                    stdio: 'inherit'
                  });
                } else {
                  console.log(`ℹ️ No package.json found for ${lambdaPath}`);
                }
                
                // Verify the shared modules were copied correctly
                const sharedMonitoringPath = path.join(sharedDestination, 'monitoring');
                if (!fs.existsSync(sharedMonitoringPath)) {
                  throw new Error(`Shared monitoring modules not found at: ${sharedMonitoringPath}`);
                }
                
                console.log(`✅ Successfully bundled ${lambdaPath}`);
                console.log(`📋 Bundle contents:`, fs.readdirSync(outputDir));
                
                return true;
              } catch (error) {
                console.error(`❌ Local bundling failed for ${lambdaPath}:`, error);
                throw error; // Don't fall back to Docker, fail the build
              }
            }
          }
        }
      });
    };

    // Receipt Status API Lambda Function with security role
    this.receiptProcessingFunction = new lambda.Function(this, 'ReceiptProcessingFunction', {
      ...commonLambdaProps,
      functionName: `irp-${environment}-receipt-status-api-${cdk.Stack.of(this).region}`,
      code: createBundledLambdaCode('src/lambda/receipt-processing'),
      handler: 'index.handler',
      memorySize: 1024, // Higher memory for image processing
      timeout: cdk.Duration.seconds(30), // Longer timeout for Textract
      role: receiptProcessingRole,
      environment: {
        ...commonEnvironment,
        TEXTRACT_ROLE_ARN: receiptProcessingRole.roleArn,
      },
    });

    // Receipt Presigned URL Lambda Function
    this.receiptPresignedUrlFunction = new lambda.Function(this, 'ReceiptPresignedUrlFunction', {
      ...commonLambdaProps,
      functionName: `irp-${environment}-receipt-presigned-url-${cdk.Stack.of(this).region}`,
      code: createBundledLambdaCode('src/lambda/receipt-presigned-url'),
      handler: 'index.handler',
      memorySize: 256, // Lower memory for URL generation
      timeout: cdk.Duration.seconds(10), // Quick operation
      role: receiptProcessingRole, // Reuse receipt processing role for S3 and DynamoDB access
    });

    // Receipt Status Lambda Function
    this.receiptStatusFunction = new lambda.Function(this, 'ReceiptStatusFunction', {
      ...commonLambdaProps,
      functionName: `irp-${environment}-receipt-status-${cdk.Stack.of(this).region}`,
      code: createBundledLambdaCode('src/lambda/receipt-status'),
      handler: 'index.handler',
      memorySize: 256, // Lower memory for status retrieval
      timeout: cdk.Duration.seconds(10), // Quick operation
      role: receiptProcessingRole, // Reuse receipt processing role for DynamoDB access
    });

    // Receipt Metadata Extractor Lambda Function
    this.receiptMetadataExtractorFunction = new lambda.Function(this, 'ReceiptMetadataExtractorFunction', {
      ...commonLambdaProps,
      functionName: `irp-${environment}-receipt-metadata-extractor-${cdk.Stack.of(this).region}`,
      code: createBundledLambdaCode('src/lambda/receipt-metadata-extractor'),
      handler: 'index.handler',
      memorySize: 256, // Lower memory for metadata extraction
      timeout: cdk.Duration.seconds(15), // Quick operation
      role: receiptProcessingRole,
    });

    // Python OCR Lambda Function for enhanced Textract processing
    this.receiptOcrPythonFunction = new lambda.Function(this, 'ReceiptOcrPythonFunction', {
      runtime: lambda.Runtime.PYTHON_3_13,
      functionName: `irp-${environment}-receipt-ocr-textract-expense-${cdk.Stack.of(this).region}`,
      code: lambda.Code.fromAsset('src/lambda/ocr-functions'),
      handler: 'ocr_with_textract.ocr_with_textract',
      memorySize: 1024,
      timeout: cdk.Duration.seconds(60),
      role: receiptProcessingRole,
      environment: {
        ...commonEnvironment,
        RECEIPT_TABLE_NAME: receiptTable.tableName,
      },
    });

    // Textract AnalyzeDocument OCR Lambda Function
    this.receiptOcrTextractDocumentFunction = new lambda.Function(this, 'ReceiptOcrTextractDocumentFunction', {
      runtime: lambda.Runtime.PYTHON_3_13,
      functionName: `irp-${environment}-receipt-ocr-textract-document-${cdk.Stack.of(this).region}`,
      code: lambda.Code.fromAsset('src/lambda/ocr-functions'),
      handler: 'ocr_with_textract_document.ocr_with_textract_document',
      memorySize: 1024,
      timeout: cdk.Duration.seconds(60),
      role: receiptProcessingRole,
      environment: {
        ...commonEnvironment,
        RECEIPT_TABLE_NAME: receiptTable.tableName,
      },
    });

    // Bedrock Data Automation OCR Lambda Function
    this.receiptOcrBdaFunction = new lambda.Function(this, 'ReceiptOcrBdaFunction', {
      runtime: lambda.Runtime.PYTHON_3_13,
      functionName: `irp-${environment}-receipt-ocr-bda-${cdk.Stack.of(this).region}`,
      code: lambda.Code.fromAsset('src/lambda/ocr-functions'),
      handler: 'ocr_with_bda.ocr_with_bda',
      memorySize: 1024,
      timeout: cdk.Duration.seconds(300), // Longer timeout for BDA async processing
      role: receiptProcessingRole,
      environment: {
        ...commonEnvironment,
        RECEIPT_TABLE_NAME: receiptTable.tableName,
        BDA_PROJECT_ARN: this.bdaProject.attrProjectArn,
      },
    });

    // LLM OCR Lambda Function
    this.receiptOcrLlmFunction = new lambda.Function(this, 'ReceiptOcrLlmFunction', {
      runtime: lambda.Runtime.PYTHON_3_13,
      functionName: `irp-${environment}-receipt-ocr-llm-${cdk.Stack.of(this).region}`,
      code: lambda.Code.fromAsset('src/lambda/ocr-functions'),
      handler: 'ocr_with_llm.ocr_with_llm',
      memorySize: 2048, // More memory for LLM processing
      timeout: cdk.Duration.seconds(180), // Longer timeout for LLM
      role: receiptProcessingRole,
      environment: {
        ...commonEnvironment,
        RECEIPT_TABLE_NAME: receiptTable.tableName,
      },
    });

    // Expense Management Lambda Function with security role
    this.expenseManagementFunction = new lambda.Function(this, 'ExpenseManagementFunction', {
      ...commonLambdaProps,
      functionName: `irp-${environment}-expense-management-${cdk.Stack.of(this).region}`,
      code: createBundledLambdaCode('src/lambda/expense-management'),
      handler: 'index.handler',
      role: expenseManagementRole,
    });

    // User Management Lambda Function with security role
    this.userManagementFunction = new lambda.Function(this, 'UserManagementFunction', {
      ...commonLambdaProps,
      functionName: `irp-${environment}-user-management-${cdk.Stack.of(this).region}`,
      code: createBundledLambdaCode('src/lambda/user-management'),
      handler: 'index.handler',
      memorySize: 256, // Lower memory for simple operations
      role: userManagementRole,
    });



    // Grant permissions to Lambda functions
    this.grantPermissions(props);

    // Approval workflow removed for simplified expense processing

    // Create Step Functions workflow for receipt processing
    this.createReceiptProcessingWorkflow(environment, props);

    // Add tags to all resources
    cdk.Tags.of(this).add('Component', 'Compute');
  }

  private grantPermissions(props: ComputeStackProps) {
    const { receiptBucket, bdaOutputBucket, userTable, expenseTable, receiptTable, receiptProcessingRole } = props;

    // Grant S3 permissions to receipt processing functions
    receiptBucket.grantReadWrite(this.receiptProcessingFunction);
    receiptBucket.grantReadWrite(this.receiptPresignedUrlFunction);
    receiptBucket.grantRead(this.receiptMetadataExtractorFunction);
    receiptBucket.grantRead(this.receiptOcrPythonFunction);
    receiptBucket.grantRead(this.receiptOcrTextractDocumentFunction);
    receiptBucket.grantRead(this.receiptOcrBdaFunction);
    bdaOutputBucket.grantRead(this.receiptOcrBdaFunction); // BDA function needs to read results
    receiptBucket.grantRead(this.receiptOcrLlmFunction);

    // Grant DynamoDB permissions to all functions
    [this.receiptProcessingFunction, this.receiptPresignedUrlFunction, this.receiptMetadataExtractorFunction, this.receiptOcrPythonFunction, this.receiptOcrTextractDocumentFunction, this.receiptOcrBdaFunction, this.receiptOcrLlmFunction, this.expenseManagementFunction, this.userManagementFunction].forEach(func => {
      userTable.grantReadWriteData(func);
      expenseTable.grantReadWriteData(func);
      receiptTable.grantReadWriteData(func);
      // Workflow table removed for simplified expense processing
    });

    // Grant Textract permissions to receipt processing functions
    [this.receiptProcessingFunction, this.receiptOcrPythonFunction, this.receiptOcrTextractDocumentFunction].forEach(func => {
      func.addToRolePolicy(new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: [
          'textract:AnalyzeExpense',
          'textract:AnalyzeDocument',
          'textract:DetectDocumentText',
          'textract:StartExpenseAnalysis',
          'textract:GetExpenseAnalysis',
        ],
        resources: ['*'],
      }));
    });

    // Grant Bedrock permissions to BDA and LLM functions
    [this.receiptOcrBdaFunction, this.receiptOcrLlmFunction].forEach(func => {
      // Bedrock model invocation (requires wildcard for model access)
      func.addToRolePolicy(new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: [
          'bedrock:InvokeModel',
          'bedrock:InvokeModelWithResponseStream',
        ],
        resources: ['*'], // Bedrock models require wildcard
      }));
      
      // Textract permissions
      func.addToRolePolicy(new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['textract:DetectDocumentText'],
        resources: ['*'], // Textract requires wildcard
      }));
    });

    receiptProcessingRole.attachInlinePolicy(new iam.Policy(this, 'BedrockDataAutomationPolicy', {
      policyName: 'BedrockDataAutomationPolicy',
      statements: [
        new iam.PolicyStatement({
          sid: 'BedrockDataAutomationAccess',
          effect: iam.Effect.ALLOW,
          actions: [
            'bedrock:InvokeDataAutomationAsync',
            'bedrock:GetDataAutomationStatus',
          ],
          resources: [
            this.bdaProject.attrProjectArn,
            `arn:aws:bedrock:*:${cdk.Stack.of(this).account}:data-automation-profile/us.data-automation-v1`,
            `arn:aws:bedrock:*:${cdk.Stack.of(this).account}:data-automation-invocation/*`,
          ],
        }),
      ],
    }));

    // Step Functions permissions removed - not used in expense management function
  }

  // Approval workflow method removed for simplified expense processing

  private createReceiptProcessingWorkflow(environment: string, props: ComputeStackProps) {
    // Read the original comprehensive workflow definition from JSON file
    const workflowDefinitionPath = path.join(__dirname, '../../../src/stepfunctions/receipt-processing-workflow.json');
    const workflowDefinition = JSON.parse(fs.readFileSync(workflowDefinitionPath, 'utf8'));

    // Replace placeholders with actual resource references
    const definitionString = JSON.stringify(workflowDefinition)
      .replace(/\$\{ExtractMetadataFunction\}/g, this.receiptMetadataExtractorFunction.functionArn)
      .replace(/\$\{TextractExpenseFunction\}/g, this.receiptOcrPythonFunction.functionArn)
      .replace(/\$\{TextractDocumentFunction\}/g, this.receiptOcrTextractDocumentFunction.functionArn)
      .replace(/\$\{BdaFunction\}/g, this.receiptOcrBdaFunction.functionArn)
      .replace(/\$\{LlmFunction\}/g, this.receiptOcrLlmFunction.functionArn)
      .replace(/\$\{ReceiptTable\}/g, props.receiptTable.tableName);

    // Create CloudWatch Log Group for Step Functions
    const receiptProcessingLogGroup = new logs.LogGroup(this, 'ReceiptProcessingWorkflowLogGroup', {
      logGroupName: `/aws/stepfunctions/irp-${environment}-receipt-processing-workflow-${cdk.Stack.of(this).region}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: environment === 'production' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    // Create the State Machine using the JSON definition
    (this as any).receiptProcessingWorkflowStateMachine = new stepfunctions.StateMachine(this, 'ReceiptProcessingWorkflow', {
      stateMachineName: `irp-${environment}-receipt-processing-workflow-${cdk.Stack.of(this).region}`,
      definitionBody: stepfunctions.DefinitionBody.fromString(definitionString),
      timeout: cdk.Duration.minutes(15), // 15 minute timeout for processing
      tracingEnabled: true,
      role: props.receiptProcessingWorkflowRole,
      logs: {
        destination: receiptProcessingLogGroup,
        level: stepfunctions.LogLevel.ALL,
        includeExecutionData: true,
      },
    });
  }
}