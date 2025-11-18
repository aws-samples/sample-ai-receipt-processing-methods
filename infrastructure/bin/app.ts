#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { IntelligentReceiptProcessingStack } from '../lib/intelligent-receipt-processing-stack';
import { getEnvironmentConfig } from '../config/environment-config';

const app = new cdk.App();

// Get environment from context - defaults to 'demo' for AWS Samples
const environment = app.node.tryGetContext('environment') || 'demo';
const config = getEnvironmentConfig(environment);

// Get region from environment variable, context parameter, or default to us-east-1
const region = process.env.AWS_REGION || app.node.tryGetContext('region') || 'us-east-1';

// Create the main stack
new IntelligentReceiptProcessingStack(app, `ai-receipt-processing-${environment}-stack`, {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: region,
  },
  environment,
  config,
  description: `AI Receipt Processing Demo - Comparing AWS AI methods for receipt processing - ${environment} environment`,
});

// Add tags to all resources
cdk.Tags.of(app).add('Project', 'AI-Receipt-Processing-Demo');
cdk.Tags.of(app).add('Environment', environment);
cdk.Tags.of(app).add('Purpose', 'AWS-Sample');

// Apply CDK Nag checks for AWS Solutions best practices
cdk.Aspects.of(app).add(new AwsSolutionsChecks({ verbose: true }));