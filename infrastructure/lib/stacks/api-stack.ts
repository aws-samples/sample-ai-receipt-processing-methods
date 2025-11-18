import * as cdk from 'aws-cdk-lib';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { NagSuppressions } from 'cdk-nag';
import { EnvironmentConfig } from '../../config/environment-config';

export interface ApiStackProps {
  environment: string;
  config: EnvironmentConfig;
  userPool: cognito.UserPool;
  userPoolClient: cognito.UserPoolClient;
  receiptProcessingFunction: lambda.Function;
  receiptPresignedUrlFunction: lambda.Function;
  receiptStatusFunction: lambda.Function;
  expenseManagementFunction: lambda.Function;
  userManagementFunction: lambda.Function;
}

export class ApiStack extends Construct {
  public readonly api: apigateway.RestApi;
  private models: { [key: string]: apigateway.Model } = {};
  private validators: { [key: string]: apigateway.RequestValidator } = {};
  private config: EnvironmentConfig;
  private cognitoAuthorizer: apigateway.CognitoUserPoolsAuthorizer;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id);

    const { environment, config, userPool, receiptProcessingFunction, receiptPresignedUrlFunction, receiptStatusFunction, expenseManagementFunction, userManagementFunction } = props;

    // Store config for use in private methods
    this.config = config;

    // Get CloudFront domain from CDK context if provided
    const cloudfrontDomain = this.node.tryGetContext('cloudfrontDomain');
    if (cloudfrontDomain) {
      console.log(`Using CloudFront domain for CORS: ${cloudfrontDomain}`);
    }

    // Create Cognito User Pool Authorizer
    this.cognitoAuthorizer = new apigateway.CognitoUserPoolsAuthorizer(this, 'CognitoAuthorizer', {
      cognitoUserPools: [userPool],
      authorizerName: `ai-receipt-${environment}-authorizer`,
      identitySource: 'method.request.header.Authorization',
    });

    // Create CloudWatch Log Group for API Gateway
    const logGroup = new logs.LogGroup(this, 'ApiGatewayLogGroup', {
      logGroupName: `/aws/apigateway/irp-${environment}-${cdk.Stack.of(this).region}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: environment === 'production' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    // Create API Gateway
    this.api = new apigateway.RestApi(this, 'Api', {
      restApiName: `irp-${environment}-api-${cdk.Stack.of(this).region}`,
      description: `Intelligent Receipt Processing API - ${environment}`,
      cloudWatchRole: true, // Enable automatic CloudWatch role creation for logging
      deployOptions: {
        stageName: environment,
        throttlingRateLimit: config.apiGatewayConfig.throttling.rateLimit,
        throttlingBurstLimit: config.apiGatewayConfig.throttling.burstLimit,
        loggingLevel: apigateway.MethodLoggingLevel.INFO,
        accessLogDestination: new apigateway.LogGroupLogDestination(logGroup),
        accessLogFormat: apigateway.AccessLogFormat.jsonWithStandardFields({
          caller: false,
          httpMethod: true,
          ip: true,
          protocol: true,
          requestTime: true,
          resourcePath: true,
          responseLength: true,
          status: true,
          user: true,
        }),
      },
      defaultCorsPreflightOptions: {
        // CloudFront domain is passed as a CloudFormation token and resolved at deploy time
        allowOrigins: this.getAllowedOrigins(config),
        allowMethods: config.apiGatewayConfig.cors.allowMethods,
        allowHeaders: config.apiGatewayConfig.cors.allowHeaders,
        allowCredentials: true,
      },
      endpointConfiguration: {
        types: [apigateway.EndpointType.REGIONAL],
      },
    });

    // Add request validation and models first
    this.addRequestValidation();

    // Add Gateway Responses for CORS on error responses
    this.addCorsGatewayResponses();

    // Create public health endpoint (no authentication required)
    this.createHealthEndpoint();

    // Create API resources and methods
    this.createReceiptEndpoints(receiptProcessingFunction, receiptPresignedUrlFunction, receiptStatusFunction);
    this.createExpenseEndpoints(expenseManagementFunction);
    this.createUserEndpoints(userManagementFunction);

    // Add tags to all resources
    cdk.Tags.of(this).add('Component', 'API');

    // CDK Nag Suppressions
    NagSuppressions.addResourceSuppressions(
      this.api,
      [
        {
          id: 'AwsSolutions-APIG3',
          reason: 'WAF not integrated for demo to reduce costs. Enable AWS WAF in production deployments.',
        },
      ],
      true
    );
  }

  private createReceiptEndpoints(receiptProcessingFunction: lambda.Function, receiptPresignedUrlFunction: lambda.Function, receiptStatusFunction: lambda.Function) {
    const receipts = this.api.root.addResource('receipts');

    // POST /receipts/upload-url (new presigned URL endpoint)
    const uploadUrl = receipts.addResource('upload-url', {
      defaultCorsPreflightOptions: {
        allowOrigins: ['*'], // Will be overridden by updated config
        allowMethods: ['POST', 'OPTIONS'],
        allowHeaders: this.config.apiGatewayConfig.cors.allowHeaders,
        allowCredentials: true,
      },
    });
    uploadUrl.addMethod('POST', new apigateway.LambdaIntegration(receiptPresignedUrlFunction), {
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizer: this.cognitoAuthorizer,
      requestValidator: this.validators.body,
      requestModels: {
        'application/json': this.models.presignedUrlRequest,
      },
    });



    // GET /receipts/{id}/status (for polling processing status)
    const receiptById = receipts.addResource('{id}');
    const receiptStatus = receiptById.addResource('status', {
      defaultCorsPreflightOptions: {
        allowOrigins: ['*'], // Will be overridden by updated config
        allowMethods: ['GET', 'OPTIONS'],
        allowHeaders: this.config.apiGatewayConfig.cors.allowHeaders,
        allowCredentials: true,
      },
    });
    receiptStatus.addMethod('GET', new apigateway.LambdaIntegration(receiptStatusFunction), {
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizer: this.cognitoAuthorizer,
    });
  }

  private createExpenseEndpoints(expenseManagementFunction: lambda.Function) {
    const expenses = this.api.root.addResource('expenses');

    // POST /expenses
    expenses.addMethod('POST', new apigateway.LambdaIntegration(expenseManagementFunction), {
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizer: this.cognitoAuthorizer,
      requestValidator: this.validators.body,
      requestModels: {
        'application/json': this.models.expense,
      },
    });

    // GET /expenses
    expenses.addMethod('GET', new apigateway.LambdaIntegration(expenseManagementFunction), {
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizer: this.cognitoAuthorizer,
    });

    // GET /expenses/{id}
    const expenseById = expenses.addResource('{id}');
    expenseById.addMethod('GET', new apigateway.LambdaIntegration(expenseManagementFunction), {
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizer: this.cognitoAuthorizer,
    });

    // PUT /expenses/{id}
    expenseById.addMethod('PUT', new apigateway.LambdaIntegration(expenseManagementFunction), {
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizer: this.cognitoAuthorizer,
      requestValidator: this.validators.full,
      requestModels: {
        'application/json': this.models.expense,
      },
      requestParameters: {
        'method.request.path.id': true,
      },
    });

    // DELETE /expenses/{id}
    expenseById.addMethod('DELETE', new apigateway.LambdaIntegration(expenseManagementFunction), {
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizer: this.cognitoAuthorizer,
    });

  }

  private createUserEndpoints(userManagementFunction: lambda.Function) {
    const users = this.api.root.addResource('users');

    // GET /users/profile
    const profile = users.addResource('profile');
    profile.addMethod('GET', new apigateway.LambdaIntegration(userManagementFunction), {
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizer: this.cognitoAuthorizer,
    });

    // PUT /users/profile
    profile.addMethod('PUT', new apigateway.LambdaIntegration(userManagementFunction), {
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizer: this.cognitoAuthorizer,
    });

  }

  private addRequestValidation() {
    // Create request validators
    const bodyValidator = new apigateway.RequestValidator(this, 'BodyValidator', {
      restApi: this.api,
      requestValidatorName: 'body-validator',
      validateRequestBody: true,
      validateRequestParameters: false,
    });

    const parameterValidator = new apigateway.RequestValidator(this, 'ParameterValidator', {
      restApi: this.api,
      requestValidatorName: 'parameter-validator',
      validateRequestBody: false,
      validateRequestParameters: true,
    });

    const fullValidator = new apigateway.RequestValidator(this, 'FullValidator', {
      restApi: this.api,
      requestValidatorName: 'full-validator',
      validateRequestBody: true,
      validateRequestParameters: true,
    });

    // Add models for request validation
    const expenseModel = new apigateway.Model(this, 'ExpenseModel', {
      restApi: this.api,
      modelName: 'ExpenseModel',
      contentType: 'application/json',
      schema: {
        type: apigateway.JsonSchemaType.OBJECT,
        properties: {
          title: { type: apigateway.JsonSchemaType.STRING, minLength: 1, maxLength: 200 },
          description: { type: apigateway.JsonSchemaType.STRING, maxLength: 1000 },
          amount: { type: apigateway.JsonSchemaType.NUMBER, minimum: 0.01 },
          currency: { type: apigateway.JsonSchemaType.STRING, pattern: '^[A-Z]{3}$' },
          category: {
            type: apigateway.JsonSchemaType.STRING,
            enum: ['meals', 'travel', 'accommodation', 'office_supplies', 'software', 'marketing', 'other']
          },
          expenseDate: { type: apigateway.JsonSchemaType.STRING, format: 'date' },
          merchantName: { type: apigateway.JsonSchemaType.STRING, maxLength: 200 },
          receiptId: { type: apigateway.JsonSchemaType.STRING },
          projectId: { type: apigateway.JsonSchemaType.STRING },
        },
        required: ['title', 'amount', 'currency', 'category', 'expenseDate'],
      },
    });

    const presignedUrlRequestModel = new apigateway.Model(this, 'PresignedUrlRequestModel', {
      restApi: this.api,
      modelName: 'PresignedUrlRequestModel',
      contentType: 'application/json',
      schema: {
        type: apigateway.JsonSchemaType.OBJECT,
        properties: {
          filename: {
            type: apigateway.JsonSchemaType.STRING,
            minLength: 1,
            maxLength: 255,
            description: 'Original filename with extension'
          },
          contentType: {
            type: apigateway.JsonSchemaType.STRING,
            pattern: '^(image\/(jpeg|jpg|png|gif|bmp|tiff|webp)|application\/pdf)$',
            description: 'MIME type of the file'
          },
          fileSize: {
            type: apigateway.JsonSchemaType.NUMBER,
            minimum: 1024, // 1KB min
            maximum: 10485760, // 10MB max
            description: 'File size in bytes'
          },
          ocrMethod: {
            type: apigateway.JsonSchemaType.STRING,
            enum: ['textract-expense', 'textract-document', 'bedrock-data-automation', 'llm'],
            description: 'OCR processing method to use'
          },
          llmModel: {
            type: apigateway.JsonSchemaType.STRING,
            maxLength: 100,
            description: 'LLM model name (required when ocrMethod is llm)'
          },
        },
        required: ['filename', 'contentType', 'fileSize'],
        additionalProperties: false,
      },
    });

    const userProfileModel = new apigateway.Model(this, 'UserProfileModel', {
      restApi: this.api,
      modelName: 'UserProfileModel',
      contentType: 'application/json',
      schema: {
        type: apigateway.JsonSchemaType.OBJECT,
        properties: {
          firstName: { type: apigateway.JsonSchemaType.STRING, minLength: 1, maxLength: 50 },
          lastName: { type: apigateway.JsonSchemaType.STRING, minLength: 1, maxLength: 50 },
          organizationId: { type: apigateway.JsonSchemaType.STRING },
          managerId: { type: apigateway.JsonSchemaType.STRING },
        },
        required: ['firstName', 'lastName'],
      },
    });

    // Store models for use in method definitions
    this.models = {
      expense: expenseModel,
      presignedUrlRequest: presignedUrlRequestModel,
      userProfile: userProfileModel,
    };

    this.validators = {
      body: bodyValidator,
      parameter: parameterValidator,
      full: fullValidator,
    };
  }

  private getAllowedOrigins(config: EnvironmentConfig): string[] {
    // Get CloudFront domain from CDK context
    const cloudfrontDomain = this.node.tryGetContext('cloudfrontDomain');

    const origins = [...config.apiGatewayConfig.cors.allowOrigins];

    // Add CloudFront domain if provided
    if (cloudfrontDomain) {
      origins.push(`https://${cloudfrontDomain}`);
    }

    return origins;
  }

  private addCorsGatewayResponses() {
    // Add Gateway Responses to handle CORS for error responses
    // For multi-region deployments, we need to allow all CloudFront distributions
    // Since API Gateway doesn't support dynamic origin matching, we use a permissive approach
    // and rely on Cognito authentication for security
    const allowedOrigins = this.getAllowedOrigins(this.config);

    // Use the first CloudFront origin (current deployment) as primary
    // Note: This means each regional deployment will only accept requests from its own CloudFront
    const primaryOrigin = allowedOrigins[0];

    const corsHeaders = {
      'Access-Control-Allow-Origin': `'${primaryOrigin}'`,
      'Access-Control-Allow-Methods': `'${this.config.apiGatewayConfig.cors.allowMethods.join(',')}'`,
      'Access-Control-Allow-Headers': `'${this.config.apiGatewayConfig.cors.allowHeaders.join(',')}'`,
      'Access-Control-Allow-Credentials': "'true'",
    };

    // Handle 401 Unauthorized responses
    new apigateway.GatewayResponse(this, 'UnauthorizedResponse', {
      restApi: this.api,
      type: apigateway.ResponseType.UNAUTHORIZED,
      responseHeaders: corsHeaders,
    });

    // Handle 403 Forbidden responses
    new apigateway.GatewayResponse(this, 'ForbiddenResponse', {
      restApi: this.api,
      type: apigateway.ResponseType.ACCESS_DENIED,
      responseHeaders: corsHeaders,
    });

    // Handle 400 Bad Request responses
    new apigateway.GatewayResponse(this, 'BadRequestResponse', {
      restApi: this.api,
      type: apigateway.ResponseType.BAD_REQUEST_BODY,
      responseHeaders: corsHeaders,
    });

    // Handle 500 Internal Server Error responses
    new apigateway.GatewayResponse(this, 'InternalServerErrorResponse', {
      restApi: this.api,
      type: apigateway.ResponseType.DEFAULT_5XX,
      responseHeaders: corsHeaders,
    });

    // Handle 4XX responses
    new apigateway.GatewayResponse(this, 'Default4XXResponse', {
      restApi: this.api,
      type: apigateway.ResponseType.DEFAULT_4XX,
      responseHeaders: corsHeaders,
    });
  }

  private createHealthEndpoint() {
    // Create a simple health check endpoint that doesn't require authentication
    const health = this.api.root.addResource('health');

    const healthMethod = health.addMethod('GET', new apigateway.MockIntegration({
      integrationResponses: [
        {
          statusCode: '200',
          responseTemplates: {
            'application/json': JSON.stringify({
              status: 'healthy',
              timestamp: '$context.requestTime',
              service: 'ai-receipt-processing-demo',
              version: '1.0.0',
              environment: 'dev'
            })
          },
        },
      ],
      requestTemplates: {
        'application/json': '{"statusCode": 200}',
      },
    }), {
      methodResponses: [
        {
          statusCode: '200',
          responseModels: {
            'application/json': apigateway.Model.EMPTY_MODEL,
          },
        },
      ],
      // No authorization required for health check
      authorizationType: apigateway.AuthorizationType.NONE,
    });

    // Suppress CDK Nag for intentionally public health endpoint
    NagSuppressions.addResourceSuppressions(
      healthMethod,
      [
        {
          id: 'AwsSolutions-APIG4',
          reason: 'Health check endpoint is intentionally public for monitoring and load balancer health checks',
        },
        {
          id: 'AwsSolutions-COG4',
          reason: 'Health check endpoint is intentionally public and does not require Cognito authentication',
        },
      ]
    );
  }
}