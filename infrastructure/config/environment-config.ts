export interface EnvironmentConfig {
  // Core Lambda configuration
  lambdaConfig: {
    timeout: number;
    memorySize: number;
    reservedConcurrency?: number;
  };
  
  // Cognito authentication configuration
  cognitoConfig: {
    passwordPolicy: {
      minLength: number;
      requireLowercase: boolean;
      requireUppercase: boolean;
      requireDigits: boolean;
      requireSymbols: boolean;
    };
    mfaConfiguration: 'OFF' | 'OPTIONAL' | 'REQUIRED';
  };
  
  // API Gateway configuration
  apiGatewayConfig: {
    throttling: {
      rateLimit: number;
      burstLimit: number;
    };
    cors: {
      allowOrigins: string[];
      allowMethods: string[];
      allowHeaders: string[];
    };
  };
  
  // S3 storage configuration
  s3Config: {
    versioning: boolean;
    encryption: boolean;
    lifecycleRules: boolean;
  };
  
  // DynamoDB configuration
  dynamoDbConfig: {
    billingMode: 'PAY_PER_REQUEST' | 'PROVISIONED';
    pointInTimeRecovery: boolean;
    encryption: boolean;
  };
  
  // Monitoring configuration (optional)
  monitoringConfig?: {
    alertEmail?: string;
  };
}

// We are having configuration setup only for a single demo environment as follows
const demoConfig: EnvironmentConfig = {
  // Lambda configuration - balanced performance and cost
  lambdaConfig: {
    timeout: 30,
    memorySize: 512, 
    // No reserved concurrency for cost optimization
  },
  
  // Cognito configuration - secure and CDK Nag compliant
  cognitoConfig: {
    passwordPolicy: {
      minLength: 8,
      requireLowercase: true,
      requireUppercase: true,
      requireDigits: true,
      requireSymbols: true, // Required by CDK Nag (COG1)
    },
    mfaConfiguration: 'OPTIONAL', // Not required for samples (will suppress COG2)
  },
  
  // API Gateway configuration - reasonable limits for demo application
  apiGatewayConfig: {
    throttling: {
      rateLimit: 1000,
      burstLimit: 2000,
    },
    cors: {
      // Allow CloudFront domain and localhost for development
      // CloudFront URL will be added dynamically after deployment
      allowOrigins: [
        'http://localhost:3000',
        'http://localhost:5173',
        // CloudFront domain will be added via context parameter
      ],
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'X-Amz-Date', 'X-Api-Key', 'X-Requested-With'],
    },
  },
  
  // S3 configuration - secure but cost-optimized
  s3Config: {
    versioning: false, // Cost optimization for dem oapplication
    encryption: true,  // Security requirement
    lifecycleRules: true, // Cleanup old data for cost optimization
  },
  
  // DynamoDB configuration - cost-effective for samples
  dynamoDbConfig: {
    billingMode: 'PAY_PER_REQUEST', // Most cost-effective for variable workloads
    pointInTimeRecovery: false, // Cost optimization for the demo application
    encryption: true, // Security requirement
  },
};

// Single environment as this is a demo application
const environments: Record<string, EnvironmentConfig> = {
  demo: demoConfig,
};

export function getEnvironmentConfig(environment: string = 'demo'): EnvironmentConfig {
  const config = environments[environment];
  if (!config) {
    throw new Error(`Unknown environment: ${environment}. Available environments: ${Object.keys(environments).join(', ')}`);
  }
  return config;
}