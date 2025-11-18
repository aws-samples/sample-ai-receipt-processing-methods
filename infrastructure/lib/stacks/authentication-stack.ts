import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { Construct } from 'constructs';
import { NagSuppressions } from 'cdk-nag';
import { EnvironmentConfig } from '../../config/environment-config';

export interface AuthenticationStackProps {
  environment: string;
  config: EnvironmentConfig;
  cloudFrontUrl?: string;
}

export class AuthenticationStack extends Construct {
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;
  public readonly userPoolDomain: cognito.UserPoolDomain;
  public readonly identityPool: cognito.CfnIdentityPool;

  constructor(scope: Construct, id: string, props: AuthenticationStackProps) {
    super(scope, id);

    const { environment, config, cloudFrontUrl } = props;

    // Create Cognito User Pool
    this.userPool = new cognito.UserPool(this, 'UserPool', {
      userPoolName: `irp-${environment}-users`,
      selfSignUpEnabled: true,
      signInAliases: {
        email: true,
        username: false,
      },
      autoVerify: {
        email: true,
      },
      standardAttributes: {
        email: {
          required: true,
          mutable: true,
        },
        givenName: {
          required: true,
          mutable: true,
        },
        familyName: {
          required: true,
          mutable: true,
        },
      },
      customAttributes: {
        role: new cognito.StringAttribute({
          minLen: 1,
          maxLen: 50,
          mutable: true,
        }),
        organizationId: new cognito.StringAttribute({
          minLen: 1,
          maxLen: 100,
          mutable: true,
        }),
        managerId: new cognito.StringAttribute({
          minLen: 0,
          maxLen: 100,
          mutable: true,
        }),
      },
      passwordPolicy: {
        minLength: config.cognitoConfig.passwordPolicy.minLength,
        requireLowercase: config.cognitoConfig.passwordPolicy.requireLowercase,
        requireUppercase: config.cognitoConfig.passwordPolicy.requireUppercase,
        requireDigits: config.cognitoConfig.passwordPolicy.requireDigits,
        requireSymbols: config.cognitoConfig.passwordPolicy.requireSymbols,
      },
      mfa: config.cognitoConfig.mfaConfiguration === 'OFF' 
        ? cognito.Mfa.OFF 
        : config.cognitoConfig.mfaConfiguration === 'OPTIONAL'
        ? cognito.Mfa.OPTIONAL
        : cognito.Mfa.REQUIRED,
      mfaSecondFactor: {
        sms: true,
        otp: true,
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy: environment === 'production' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    // Suppress MFA and Advanced Security for demo (COG2, COG3)
    NagSuppressions.addResourceSuppressions(
      this.userPool,
      [
        {
          id: 'AwsSolutions-COG2',
          reason: 'MFA set to OPTIONAL for demo to improve user experience. Production deployments should set mfaConfiguration to REQUIRED in environment config.',
        },
        {
          id: 'AwsSolutions-COG3',
          reason: 'Advanced Security Mode requires Cognito Plus feature plan which adds cost for demo. Production deployments should enable Advanced Security Mode or use userPoolAddOns with advancedSecurityMode: ENFORCED.',
        },
      ],
      true
    );

    // Create Cognito Domain for hosted UI
    // Use full account ID for stable, unique domain prefix
    const stackAccount = cdk.Stack.of(this).account;
    this.userPoolDomain = new cognito.UserPoolDomain(this, 'UserPoolDomain', {
      userPool: this.userPool,
      cognitoDomain: {
        domainPrefix: `irp-${environment}-${stackAccount}`,
      },
    });

    // Create User Pool Client
    this.userPoolClient = new cognito.UserPoolClient(this, 'UserPoolClient', {
      userPool: this.userPool,
      userPoolClientName: `irp-${environment}-client`,
      generateSecret: false, // For web applications
      authFlows: {
        userPassword: true,
        userSrp: true,
        custom: true,
      },
      oAuth: {
        flows: {
          authorizationCodeGrant: true,
        },
        scopes: [
          cognito.OAuthScope.EMAIL,
          cognito.OAuthScope.OPENID,
          cognito.OAuthScope.PROFILE,
        ],
        callbackUrls: cloudFrontUrl 
          ? [cloudFrontUrl]
          : ['http://localhost:3000', 'https://localhost:3000'],
        logoutUrls: cloudFrontUrl 
          ? [cloudFrontUrl]
          : ['http://localhost:3000', 'https://localhost:3000'],
      },
      supportedIdentityProviders: [
        cognito.UserPoolClientIdentityProvider.COGNITO,
      ],
      preventUserExistenceErrors: true,
      refreshTokenValidity: cdk.Duration.days(30),
      accessTokenValidity: cdk.Duration.hours(1),
      idTokenValidity: cdk.Duration.hours(1),
    });

    // Create Identity Pool for AWS resource access
    this.identityPool = new cognito.CfnIdentityPool(this, 'IdentityPool', {
      identityPoolName: `irp_${environment}_identity_pool`,
      allowUnauthenticatedIdentities: false,
      cognitoIdentityProviders: [
        {
          clientId: this.userPoolClient.userPoolClientId,
          providerName: this.userPool.userPoolProviderName,
        },
      ],
    });

    // Create IAM roles for authenticated users
    const authenticatedRole = new cdk.aws_iam.Role(this, 'AuthenticatedRole', {
      assumedBy: new cdk.aws_iam.FederatedPrincipal(
        'cognito-identity.amazonaws.com',
        {
          StringEquals: {
            'cognito-identity.amazonaws.com:aud': this.identityPool.ref,
          },
          'ForAnyValue:StringLike': {
            'cognito-identity.amazonaws.com:amr': 'authenticated',
          },
        },
        'sts:AssumeRoleWithWebIdentity'
      ),
    });

    // Add custom Cognito permissions (replaces AmazonCognitoPowerUser)
    authenticatedRole.addToPolicy(new cdk.aws_iam.PolicyStatement({
      sid: 'CognitoUserAccess',
      effect: cdk.aws_iam.Effect.ALLOW,
      actions: [
        'cognito-idp:GetUser',
        'cognito-idp:UpdateUserAttributes',
        'cognito-idp:ChangePassword',
      ],
      resources: [this.userPool.userPoolArn],
    }));

    // Attach role to identity pool
    new cognito.CfnIdentityPoolRoleAttachment(this, 'IdentityPoolRoleAttachment', {
      identityPoolId: this.identityPool.ref,
      roles: {
        authenticated: authenticatedRole.roleArn,
      },
    });

    // Add tags to all resources
    cdk.Tags.of(this).add('Component', 'Authentication');
  }
}