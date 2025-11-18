// Frontend hosting infrastructure for the Progressive Web App
// Includes S3 static website hosting and CloudFront distribution

import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import { NagSuppressions } from 'cdk-nag';

import { EnvironmentConfig } from '../../config/environment-config';

export interface FrontendStackProps extends cdk.StackProps {
  environment: string;
  config: EnvironmentConfig;
  apiGatewayUrl: string;
  userPoolId: string;
  userPoolClientId: string;
  identityPoolId: string;
}

export class FrontendStack extends Construct {
  public readonly websiteBucket: s3.Bucket;
  public readonly distribution: cloudfront.Distribution;
  public readonly websiteUrl: string;

  constructor(scope: Construct, id: string, props: FrontendStackProps) {
    super(scope, id);

    const { environment, config, apiGatewayUrl, userPoolId, userPoolClientId, identityPoolId } = props;
    const stack = cdk.Stack.of(this);

    // Store API Gateway URL for frontend configuration (no CloudFront proxy needed)

    // Create S3 bucket for static website hosting (private bucket with CloudFront access)
    this.websiteBucket = new s3.Bucket(this, 'WebsiteBucket', {
      bucketName: `irp-${environment}-frontend-${stack.account}-${stack.region}`,
      publicReadAccess: false,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: environment === 'production' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: environment !== 'production',
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
    });

    // Create CloudFront Origin Access Identity
    const originAccessIdentity = new cloudfront.OriginAccessIdentity(this, 'OAI', {
      comment: `OAI for ${environment} frontend`,
    });

    // Grant CloudFront access to S3 bucket
    this.websiteBucket.addToResourcePolicy(
      new iam.PolicyStatement({
        actions: ['s3:GetObject'],
        resources: [this.websiteBucket.arnForObjects('*')],
        principals: [originAccessIdentity.grantPrincipal],
      })
    );

    // Create simplified Response Headers Policy for security
    const responseHeadersPolicy = new cloudfront.ResponseHeadersPolicy(this, 'ResponseHeadersPolicy', {
      responseHeadersPolicyName: `irp-${environment}-response-headers-${stack.region}`,
      comment: `Response headers policy for ${environment} environment`,
      securityHeadersBehavior: {
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: { referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN, override: true },
        strictTransportSecurity: {
          accessControlMaxAge: cdk.Duration.seconds(31536000),
          includeSubdomains: true,
          override: true,
        },
      },
    });

    // Create optimized CloudFront distribution for modern UI
    this.distribution = new cloudfront.Distribution(this, 'Distribution', {
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessIdentity(this.websiteBucket, {
          originAccessIdentity,
        }),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
        cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD_OPTIONS,
        compress: true,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: responseHeadersPolicy,
        functionAssociations: [
          {
            function: new cloudfront.Function(this, 'MimeTypeFixFunction', {
              functionName: `irp-${environment}-mime-type-fix-${stack.region}`,
              code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
    var response = event.response;
    var request = event.request;
    
    // Set correct MIME type based on file extension
    if (request.uri.endsWith('.js') || request.uri.endsWith('.mjs')) {
        response.headers['content-type'] = { value: 'application/javascript; charset=utf-8' };
    } else if (request.uri.endsWith('.css')) {
        response.headers['content-type'] = { value: 'text/css; charset=utf-8' };
    } else if (request.uri.endsWith('.json')) {
        response.headers['content-type'] = { value: 'application/json; charset=utf-8' };
    } else if (request.uri.endsWith('.html')) {
        response.headers['content-type'] = { value: 'text/html; charset=utf-8' };
    } else if (request.uri.endsWith('.svg')) {
        response.headers['content-type'] = { value: 'image/svg+xml' };
    } else if (request.uri.endsWith('.png')) {
        response.headers['content-type'] = { value: 'image/png' };
    } else if (request.uri.endsWith('.jpg') || request.uri.endsWith('.jpeg')) {
        response.headers['content-type'] = { value: 'image/jpeg' };
    } else if (request.uri.endsWith('.woff2')) {
        response.headers['content-type'] = { value: 'font/woff2' };
    } else if (request.uri.endsWith('.woff')) {
        response.headers['content-type'] = { value: 'font/woff' };
    }
    
    // Add security headers for all responses
    response.headers['x-content-type-options'] = { value: 'nosniff' };
    
    return response;
}
              `),
            }),
            eventType: cloudfront.FunctionEventType.VIEWER_RESPONSE,
          },
        ],
      },
      additionalBehaviors: {
        // JavaScript modules - critical for proper MIME type
        '/js/*': {
          origin: origins.S3BucketOrigin.withOriginAccessIdentity(this.websiteBucket, {
            originAccessIdentity,
          }),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
          cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD_OPTIONS,
          compress: true,
          cachePolicy: new cloudfront.CachePolicy(this, 'JavaScriptCachePolicy', {
            cachePolicyName: `irp-${environment}-javascript-${stack.region}`,
            comment: 'Optimized caching for JavaScript modules with proper MIME types',
            defaultTtl: cdk.Duration.days(30),
            maxTtl: cdk.Duration.days(365),
            minTtl: cdk.Duration.seconds(0),
            enableAcceptEncodingGzip: true,
            enableAcceptEncodingBrotli: true,
          }),
          responseHeadersPolicy: responseHeadersPolicy,
          functionAssociations: [
            {
              function: new cloudfront.Function(this, 'JSMimeTypeFunction', {
                functionName: `irp-${environment}-js-mime-type-${stack.region}`,
                code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
    var response = event.response;
    var request = event.request;
    
    // Set correct MIME type for JavaScript files
    if (request.uri.endsWith('.js') || request.uri.endsWith('.mjs')) {
        response.headers['content-type'] = { value: 'application/javascript' };
    } else if (request.uri.endsWith('.css')) {
        response.headers['content-type'] = { value: 'text/css' };
    }
    
    // Add security headers
    response.headers['x-content-type-options'] = { value: 'nosniff' };
    
    return response;
}
                `),
              }),
              eventType: cloudfront.FunctionEventType.VIEWER_RESPONSE,
            },
          ],
        },
        // CSS files
        '/css/*': {
          origin: origins.S3BucketOrigin.withOriginAccessIdentity(this.websiteBucket, {
            originAccessIdentity,
          }),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
          cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD_OPTIONS,
          compress: true,
          cachePolicy: new cloudfront.CachePolicy(this, 'CSSCachePolicy', {
            cachePolicyName: `irp-${environment}-css-${stack.region}`,
            comment: 'Optimized caching for CSS files',
            defaultTtl: cdk.Duration.days(30),
            maxTtl: cdk.Duration.days(365),
            minTtl: cdk.Duration.seconds(0),
            enableAcceptEncodingGzip: true,
            enableAcceptEncodingBrotli: true,
          }),
          responseHeadersPolicy: responseHeadersPolicy,
        },
        // Optimize caching for static assets with modern UI build
        '/assets/*': {
          origin: origins.S3BucketOrigin.withOriginAccessIdentity(this.websiteBucket, {
            originAccessIdentity,
          }),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
          cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD_OPTIONS,
          compress: true,
          cachePolicy: new cloudfront.CachePolicy(this, 'StaticAssetsCachePolicy', {
            cachePolicyName: `irp-${environment}-static-assets-${stack.region}`,
            comment: 'Optimized caching for static assets (JS, CSS, images)',
            defaultTtl: cdk.Duration.days(30),
            maxTtl: cdk.Duration.days(365),
            minTtl: cdk.Duration.seconds(0),
            enableAcceptEncodingGzip: true,
            enableAcceptEncodingBrotli: true,
          }),
          responseHeadersPolicy: responseHeadersPolicy,
        },
        // Service Worker caching
        '/sw.js': {
          origin: origins.S3BucketOrigin.withOriginAccessIdentity(this.websiteBucket, {
            originAccessIdentity,
          }),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
          cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD_OPTIONS,
          compress: true,
          cachePolicy: new cloudfront.CachePolicy(this, 'ServiceWorkerCachePolicy', {
            cachePolicyName: `irp-${environment}-service-worker-${stack.region}`,
            comment: 'No caching for service worker to ensure updates',
            defaultTtl: cdk.Duration.seconds(0),
            maxTtl: cdk.Duration.seconds(0),
            minTtl: cdk.Duration.seconds(0),
          }),
          responseHeadersPolicy: responseHeadersPolicy,
        },
      },
      errorResponses: [
        {
          httpStatus: 404,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: cdk.Duration.minutes(30),
        },
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: cdk.Duration.minutes(30),
        },
      ],
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      enabled: true,
      comment: `${environment} - Intelligent Receipt Processing Frontend`,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
    });

    this.websiteUrl = `https://${this.distribution.distributionDomainName}`;

    // Suppress CFR4 for default CloudFront certificate (demo limitation)
    NagSuppressions.addResourceSuppressions(
      this.distribution,
      [
        {
          id: 'AwsSolutions-CFR4',
          reason: 'Using default CloudFront certificate for demo. The minimumProtocolVersion setting only applies to custom SSL certificates with ACM. For production, use a custom domain with ACM certificate to enforce TLS 1.2+.',
        },
      ],
      true
    );

    // Deploy the pre-built React application (config will be updated separately)
    const deployment = new s3deploy.BucketDeployment(this, 'DeployWebsite', {
      sources: [
        s3deploy.Source.asset('./src/frontend/dist'),
      ],
      destinationBucket: this.websiteBucket,
      distribution: this.distribution,
      distributionPaths: ['/*'],
      memoryLimit: 1024, // Increase memory for better performance
      retainOnDelete: false,
      prune: false, // Don't prune to avoid removing config.json
      // Set correct MIME types for different file types
      contentLanguage: 'en',
      cacheControl: [
        s3deploy.CacheControl.setPublic(),
        s3deploy.CacheControl.maxAge(cdk.Duration.days(1)),
      ],
      // Ensure proper content types are set
      metadata: {
        'Cache-Control': 'public, max-age=86400',
      },
    });

    // Suppress CDK Nag warning for BucketDeployment Lambda (CDK-managed construct)
    NagSuppressions.addResourceSuppressionsByPath(
      stack,
      `/${stack.stackName}/Custom::CDKBucketDeployment8693BB64968944B69AAFB0CC9EB8756C1024MiB/Resource`,
      [
        {
          id: 'AwsSolutions-L1',
          reason: 'BucketDeployment Lambda is managed by CDK and will be updated by AWS when CDK updates the construct.',
        },
      ]
    );

    // Outputs
    new cdk.CfnOutput(stack, 'WebsiteBucketName', {
      value: this.websiteBucket.bucketName,
      description: 'S3 Bucket for frontend hosting',
    });

    new cdk.CfnOutput(stack, 'CloudFrontDomainName', {
      value: this.distribution.distributionDomainName,
      description: 'CloudFront Domain Name',
    });

    // Add tags
    cdk.Tags.of(this).add('Component', 'Frontend');
    cdk.Tags.of(this).add('Environment', environment);
    cdk.Tags.of(this).add('Project', 'IntelligentReceiptProcessing');

    // CDK Nag Suppressions for CloudFront optional features
    NagSuppressions.addResourceSuppressions(
      this.distribution,
      [
        {
          id: 'AwsSolutions-CFR1',
          reason: 'Geo restrictions not required for global demo sample. Configure based on your requirements in production.',
        },
        {
          id: 'AwsSolutions-CFR2',
          reason: 'WAF not integrated for demo to reduce costs. Enable AWS WAF in production deployments.',
        },
        {
          id: 'AwsSolutions-CFR3',
          reason: 'CloudFront access logging disabled for demo to reduce costs. Enable in production deployments.',
        },
        {
          id: 'AwsSolutions-CFR7',
          reason: 'Using Origin Access Identity (OAI) which is still supported. Migration to Origin Access Control (OAC) can be done in future updates.',
        },
      ],
      true
    );

    // S3 Access Logging for frontend bucket
    NagSuppressions.addResourceSuppressions(
      this.websiteBucket,
      [
        {
          id: 'AwsSolutions-S1',
          reason: 'S3 server access logs disabled for demo to reduce costs and complexity. Enable in production deployments.',
        },
      ],
      true
    );
  }
}