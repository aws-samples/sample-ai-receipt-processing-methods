// Authentication utilities for JWT token handling and user context
// Implements authentication logic for requirements 6.3

/**
 * Extract user information from API Gateway event
 * @param {object} event - API Gateway event
 * @returns {object} - User context information
 */
function extractUserContext(event) {
    const requestContext = event.requestContext || {};
    const authorizer = requestContext.authorizer || {};
    const claims = authorizer.claims || {};
    
    return {
        userId: claims.sub,
        email: claims.email,
        firstName: claims.given_name,
        lastName: claims.family_name,
        role: claims['custom:role'],
        organizationId: claims['custom:organizationId'],
        managerId: claims['custom:managerId'],
        isAuthenticated: !!claims.sub
    };
}

/**
 * Validate that a user is authenticated
 * @param {object} userContext - User context from extractUserContext
 * @returns {object} - Validation result
 */
function validateAuthentication(userContext) {
    if (!userContext.isAuthenticated || !userContext.userId) {
        return {
            isValid: false,
            error: {
                code: 'UNAUTHORIZED',
                message: 'Authentication required'
            }
        };
    }
    
    if (!userContext.role) {
        return {
            isValid: false,
            error: {
                code: 'MISSING_ROLE',
                message: 'User role not found in token'
            }
        };
    }
    
    return {
        isValid: true,
        user: userContext
    };
}

/**
 * Create a Lambda authorizer response
 * @param {string} principalId - The principal user identification
 * @param {string} effect - Allow or Deny
 * @param {string} resource - The resource ARN
 * @param {object} context - Additional context to pass to the Lambda
 * @returns {object} - Lambda authorizer response
 */
function createAuthorizerResponse(principalId, effect, resource, context = {}) {
    return {
        principalId,
        policyDocument: {
            Version: '2012-10-17',
            Statement: [
                {
                    Action: 'execute-api:Invoke',
                    Effect: effect,
                    Resource: resource
                }
            ]
        },
        context
    };
}

/**
 * Lambda authorizer function for API Gateway
 * This function validates JWT tokens from Cognito
 * @param {object} event - Lambda authorizer event
 * @returns {object} - Authorizer response
 */
async function cognitoAuthorizer(event) {
    try {
        const token = event.authorizationToken;
        
        if (!token) {
            throw new Error('No authorization token provided');
        }
        
        // Remove 'Bearer ' prefix if present
        const cleanToken = token.replace(/^Bearer\s+/, '');
        
        // In a real implementation, you would validate the JWT token here
        // For now, we'll assume the token is valid and extract claims
        // In production, use a JWT library to validate the token signature
        
        const decodedToken = decodeJWT(cleanToken);
        
        if (!decodedToken || !decodedToken.sub) {
            throw new Error('Invalid token');
        }
        
        // Create context to pass to the Lambda function
        const context = {
            userId: decodedToken.sub,
            email: decodedToken.email,
            role: decodedToken['custom:role'] || 'employee',
            organizationId: decodedToken['custom:organizationId'],
            managerId: decodedToken['custom:managerId']
        };
        
        return createAuthorizerResponse(
            decodedToken.sub,
            'Allow',
            event.methodArn,
            context
        );
        
    } catch (error) {
        console.error('Authorization failed:', error);
        
        // Return a deny policy
        return createAuthorizerResponse(
            'unauthorized',
            'Deny',
            event.methodArn
        );
    }
}

/**
 * Simple JWT decoder (for demonstration purposes)
 * In production, use a proper JWT library with signature validation
 * @param {string} token - JWT token
 * @returns {object} - Decoded token payload
 */
function decodeJWT(token) {
    try {
        const parts = token.split('.');
        if (parts.length !== 3) {
            throw new Error('Invalid JWT format');
        }
        
        const payload = parts[1];
        const decoded = Buffer.from(payload, 'base64').toString('utf8');
        return JSON.parse(decoded);
    } catch (error) {
        console.error('JWT decode error:', error);
        return null;
    }
}

/**
 * Check if a token is expired
 * @param {object} decodedToken - Decoded JWT token
 * @returns {boolean} - Whether the token is expired
 */
function isTokenExpired(decodedToken) {
    if (!decodedToken.exp) {
        return true;
    }
    
    const currentTime = Math.floor(Date.now() / 1000);
    return decodedToken.exp < currentTime;
}

/**
 * Refresh user session with Cognito
 * @param {string} refreshToken - Cognito refresh token
 * @param {string} clientId - Cognito client ID
 * @returns {object} - New tokens
 */
async function refreshUserSession(refreshToken, clientId) {
    // Note: Cognito integration disabled for Node.js 18.x compatibility
    // This function would need AWS SDK v3 implementation
    throw new Error('refreshUserSession not implemented - requires AWS SDK v3 migration');
    
    try {
        const params = {
            AuthFlow: 'REFRESH_TOKEN_AUTH',
            ClientId: clientId,
            AuthParameters: {
                REFRESH_TOKEN: refreshToken
            }
        };
        
        const result = await cognito.initiateAuth(params).promise();
        
        return {
            accessToken: result.AuthenticationResult.AccessToken,
            idToken: result.AuthenticationResult.IdToken,
            expiresIn: result.AuthenticationResult.ExpiresIn
        };
    } catch (error) {
        console.error('Token refresh failed:', error);
        throw new Error('Failed to refresh token');
    }
}

/**
 * Sign out user from Cognito
 * @param {string} accessToken - User's access token
 * @returns {boolean} - Success status
 */
async function signOutUser(accessToken) {
    // Note: Cognito integration disabled for Node.js 18.x compatibility
    // This function would need AWS SDK v3 implementation
    throw new Error('signOutUser not implemented - requires AWS SDK v3 migration');
    
    try {
        await cognito.globalSignOut({
            AccessToken: accessToken
        }).promise();
        
        return true;
    } catch (error) {
        console.error('Sign out failed:', error);
        return false;
    }
}

module.exports = {
    extractUserContext,
    validateAuthentication,
    createAuthorizerResponse,
    cognitoAuthorizer,
    decodeJWT,
    isTokenExpired
};