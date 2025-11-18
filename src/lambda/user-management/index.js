// User Management Lambda Function
// Handles user profile management and role-based access control

const AWS = require('aws-sdk');

// User management uses API Gateway Cognito Authorizer for authentication

// Initialize AWS services
const dynamodb = new AWS.DynamoDB.DocumentClient();
const cognito = new AWS.CognitoIdentityServiceProvider();

// Environment variables
const USER_TABLE_NAME = process.env.USER_TABLE_NAME;
const EXPENSE_TABLE_NAME = process.env.EXPENSE_TABLE_NAME;
const USER_POOL_ID = process.env.USER_POOL_ID;

// Valid user roles
const VALID_ROLES = ['employee', 'admin'];

const mainHandler = async (event, context) => {
    const startTime = Date.now();
    
    try {
        // Handle CORS preflight requests
        if (event.httpMethod === 'OPTIONS') {
            return {
                statusCode: 200,
                headers: {
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
                    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Amz-Date, X-Api-Key, X-Requested-With',
                    'Access-Control-Allow-Credentials': 'true',
                },
                body: ''
            };
        }

        // Extract user ID from Cognito JWT token (same method as expense management)
        let userId;
        const authHeader = event.headers?.Authorization || event.headers?.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return {
                statusCode: 401,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                },
                body: JSON.stringify({ error: 'Authorization required' })
            };
        }

        // API Gateway Cognito Authorizer validates the token
        // Extract user info from authorizer context
        const claims = event.requestContext?.authorizer?.claims;
        userId = claims?.sub;
        const userRole = claims?.['custom:role'] || claims?.role || 'employee';
        
        if (!userId) {
            return {
                statusCode: 401,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                    'Access-Control-Allow-Credentials': 'true'
                },
                body: JSON.stringify({ error: 'Authorization required' })
            };
        }

        const { httpMethod, pathParameters, body, requestContext } = event;
        
        console.log('User management request started', {
            httpMethod,
            userId,
            path: event.path
        });
        
        let result;
        const resource = event.resource || event.path;
        
        switch (httpMethod) {
            case 'GET':
                if (resource?.includes('/profile')) {
                    // GET /users/profile - get current user's profile
                    result = await getUserProfile(userId, userId, userRole);
                } else if (pathParameters && pathParameters.userId) {
                    result = await getUserProfile(pathParameters.userId, userId, userRole);
                } else {
                    result = await listUsers(userId, userRole);
                }
                break;
            case 'POST':
                result = await createUser(JSON.parse(body || '{}'), userId, userRole);
                break;
            case 'PUT':
                if (resource?.includes('/profile')) {
                    // PUT /users/profile - update current user's profile
                    result = await updateUserProfile(userId, JSON.parse(body || '{}'), userId, userRole);
                } else if (pathParameters && pathParameters.userId) {
                    result = await updateUserProfile(pathParameters.userId, JSON.parse(body || '{}'), userId, userRole);
                } else {
                    throw new Error(
                        ERROR_TYPES.VALIDATION,
                        'User ID required in path'
                    );
                }
                break;
            case 'DELETE':
                result = await deleteUser(pathParameters.userId, userId, userRole);
                break;
            default:
                throw new errorHandler.ApplicationError(
                    ERROR_TYPES.VALIDATION,
                    'Method not allowed'
                );
        }

        const duration = Date.now() - startTime;
        
        console.log('User management request completed', {
            httpMethod,
            duration,
            statusCode: result.statusCode
        });

        return result;

    } catch (error) {
        const duration = Date.now() - startTime;
        
        console.error('User management error', {
            error: error.message,
            method: event.httpMethod || 'unknown',
            duration
        });
        
        return {
            statusCode: 500,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
                'Access-Control-Allow-Credentials': 'true'
            },
            body: JSON.stringify({
                success: false,
                error: {
                    code: 'INTERNAL_ERROR',
                    message: error.message,
                    requestId: context.awsRequestId
                }
            })
        };
    }
};

// Export handler directly
exports.handler = mainHandler;

function createResponse(statusCode, body) {
    return {
        statusCode,
        headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': process.env.CLOUDFRONT_DOMAIN || 'http://localhost:3000',
            'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
            'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS'
        },
        body: JSON.stringify(body)
    };
}

function hasPermission(requestingUserRole, targetUserId, requestingUserId, action) {
    // Admin can do everything
    if (requestingUserRole === 'admin') {
        return true;
    }
    
    // Users can view/update their own profile
    if (targetUserId === requestingUserId && ['view', 'update'].includes(action)) {
        return true;
    }
    
    // Managers can view their team members
    if (requestingUserRole === 'manager' && action === 'view') {
        return true;
    }
    
    // Only admins can create/delete users
    if (['create', 'delete'].includes(action)) {
        return requestingUserRole === 'admin';
    }
    
    return false;
}

async function getUserProfile(targetUserId, requestingUserId, requestingUserRole) {
    try {
        // Check permissions
        if (!hasPermission(requestingUserRole, targetUserId, requestingUserId, 'view')) {
            return createResponse(403, { 
                error: {
                    code: 'INSUFFICIENT_PERMISSIONS',
                    message: 'You do not have permission to view this user profile'
                }
            });
        }
        
        // Get user from DynamoDB
        let result = await dynamodb.get({
            TableName: USER_TABLE_NAME,
            Key: { userId: targetUserId }
        }).promise();
        
        // If user doesn't exist in DynamoDB but we have a valid token, create the record
        if (!result.Item && targetUserId === requestingUserId) {
            console.log('User not found in DynamoDB, creating from token data', { userId: targetUserId });
            
            // Extract user info from the token (we have access to the payload in the main handler)
            // For now, create a basic user record
            const userRecord = {
                userId: targetUserId,
                email: '', // Will be populated from token if available
                firstName: '',
                lastName: '',
                role: requestingUserRole || 'employee',
                organizationId: 'default',
                managerId: null,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                isActive: true
            };
            
            // Try to get more details from Cognito
            try {
                const cognitoUser = await cognito.adminGetUser({
                    UserPoolId: USER_POOL_ID,
                    Username: targetUserId
                }).promise();
                
                // Extract attributes from Cognito
                const attributes = cognitoUser.UserAttributes || [];
                const getAttr = (name) => attributes.find(attr => attr.Name === name)?.Value || '';
                
                userRecord.email = getAttr('email');
                userRecord.firstName = getAttr('given_name');
                userRecord.lastName = getAttr('family_name');
                userRecord.role = getAttr('custom:role') || requestingUserRole || 'employee';
                userRecord.organizationId = getAttr('custom:organizationId') || 'default';
                userRecord.managerId = getAttr('custom:managerId') || null;
                
            } catch (cognitoError) {
                console.warn('Could not fetch user details from Cognito', { 
                    userId: targetUserId, 
                    error: cognitoError.message 
                });
            }
            
            // Create the user record in DynamoDB
            await dynamodb.put({
                TableName: USER_TABLE_NAME,
                Item: userRecord
            }).promise();
            
            result = { Item: userRecord };
            console.log('Created user record in DynamoDB', { userId: targetUserId });
        } else if (!result.Item) {
            return createResponse(404, { 
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found'
                }
            });
        }
        
        // Remove sensitive information for non-admin users
        const user = { ...result.Item };
        if (requestingUserRole !== 'admin' && targetUserId !== requestingUserId) {
            delete user.email;
            delete user.managerId;
        }
        
        return createResponse(200, { user });
    } catch (error) {
        console.error('Error getting user profile:', error);
        throw error;
    }
}

async function listUsers(requestingUserId, requestingUserRole) {
    try {
        // Only managers and admins can list users
        if (!['manager', 'admin'].includes(requestingUserRole)) {
            return createResponse(403, { 
                error: {
                    code: 'INSUFFICIENT_PERMISSIONS',
                    message: 'You do not have permission to list users'
                }
            });
        }
        
        let scanParams = {
            TableName: USER_TABLE_NAME
        };
        
        // If manager, only show their team members
        if (requestingUserRole === 'manager') {
            scanParams.FilterExpression = 'managerId = :managerId';
            scanParams.ExpressionAttributeValues = {
                ':managerId': requestingUserId
            };
        }
        
        const result = await dynamodb.scan(scanParams).promise();
        
        // Remove sensitive information for managers
        const users = result.Items.map(user => {
            if (requestingUserRole === 'manager') {
                const { email, ...publicUser } = user;
                return publicUser;
            }
            return user;
        });
        
        return createResponse(200, { users });
    } catch (error) {
        console.error('Error listing users:', error);
        throw error;
    }
}

async function createUser(userData, requestingUserId, requestingUserRole) {
    try {
        // Only admins can create users
        if (!hasPermission(requestingUserRole, null, requestingUserId, 'create')) {
            return createResponse(403, { 
                error: {
                    code: 'INSUFFICIENT_PERMISSIONS',
                    message: 'You do not have permission to create users'
                }
            });
        }
        
        // Validate required fields
        const { email, firstName, lastName, role, organizationId, managerId } = userData;
        
        if (!email || !firstName || !lastName || !role || !organizationId) {
            return createResponse(400, { 
                error: {
                    code: 'VALIDATION_ERROR',
                    message: 'Missing required fields: email, firstName, lastName, role, organizationId'
                }
            });
        }
        
        // Validate role
        if (!VALID_ROLES.includes(role)) {
            return createResponse(400, { 
                error: {
                    code: 'INVALID_ROLE',
                    message: `Invalid role. Must be one of: ${VALID_ROLES.join(', ')}`
                }
            });
        }
        
        // Create user in Cognito
        const cognitoParams = {
            UserPoolId: USER_POOL_ID,
            Username: email,
            UserAttributes: [
                { Name: 'email', Value: email },
                { Name: 'given_name', Value: firstName },
                { Name: 'family_name', Value: lastName },
                { Name: 'custom:role', Value: role },
                { Name: 'custom:organizationId', Value: organizationId },
                { Name: 'email_verified', Value: 'true' }
            ],
            TemporaryPassword: generateTemporaryPassword(),
            MessageAction: 'SUPPRESS' // Don't send welcome email, we'll handle it
        };
        
        if (managerId) {
            cognitoParams.UserAttributes.push({ Name: 'custom:managerId', Value: managerId });
        }
        
        const cognitoResult = await cognito.adminCreateUser(cognitoParams).promise();
        const userId = cognitoResult.User.Username;
        
        // Create user record in DynamoDB
        const userRecord = {
            userId,
            email,
            firstName,
            lastName,
            role,
            organizationId,
            managerId: managerId || null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            isActive: true
        };
        
        await dynamodb.put({
            TableName: USER_TABLE_NAME,
            Item: userRecord
        }).promise();
        
        return createResponse(201, { 
            message: 'User created successfully',
            user: userRecord
        });
    } catch (error) {
        console.error('Error creating user:', error);
        
        // Handle Cognito-specific errors
        if (error.code === 'UsernameExistsException') {
            return createResponse(409, { 
                error: {
                    code: 'USER_EXISTS',
                    message: 'User with this email already exists'
                }
            });
        }
        
        throw error;
    }
}

async function updateUserProfile(targetUserId, userData, requestingUserId, requestingUserRole) {
    try {
        // Check permissions
        if (!hasPermission(requestingUserRole, targetUserId, requestingUserId, 'update')) {
            return createResponse(403, { 
                error: {
                    code: 'INSUFFICIENT_PERMISSIONS',
                    message: 'You do not have permission to update this user profile'
                }
            });
        }
        
        // Get current user data
        const currentUser = await dynamodb.get({
            TableName: USER_TABLE_NAME,
            Key: { userId: targetUserId }
        }).promise();
        
        if (!currentUser.Item) {
            return createResponse(404, { 
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found'
                }
            });
        }
        
        // Prepare update data
        const allowedUpdates = ['firstName', 'lastName'];
        
        // Admins can update more fields
        if (requestingUserRole === 'admin') {
            allowedUpdates.push('role', 'organizationId', 'managerId', 'isActive');
        }
        
        const updates = {};
        const cognitoUpdates = [];
        
        for (const [key, value] of Object.entries(userData)) {
            if (allowedUpdates.includes(key) && value !== undefined) {
                updates[key] = value;
                
                // Map to Cognito attributes
                if (key === 'firstName') {
                    cognitoUpdates.push({ Name: 'given_name', Value: value });
                } else if (key === 'lastName') {
                    cognitoUpdates.push({ Name: 'family_name', Value: value });
                } else if (key === 'role') {
                    if (!VALID_ROLES.includes(value)) {
                        return createResponse(400, { 
                            error: {
                                code: 'INVALID_ROLE',
                                message: `Invalid role. Must be one of: ${VALID_ROLES.join(', ')}`
                            }
                        });
                    }
                    cognitoUpdates.push({ Name: 'custom:role', Value: value });
                } else if (key === 'organizationId') {
                    cognitoUpdates.push({ Name: 'custom:organizationId', Value: value });
                } else if (key === 'managerId') {
                    cognitoUpdates.push({ Name: 'custom:managerId', Value: value || '' });
                }
            }
        }
        
        if (Object.keys(updates).length === 0) {
            return createResponse(400, { 
                error: {
                    code: 'NO_UPDATES',
                    message: 'No valid fields to update'
                }
            });
        }
        
        // Update Cognito user attributes
        if (cognitoUpdates.length > 0) {
            await cognito.adminUpdateUserAttributes({
                UserPoolId: USER_POOL_ID,
                Username: targetUserId,
                UserAttributes: cognitoUpdates
            }).promise();
        }
        
        // Update DynamoDB record
        updates.updatedAt = new Date().toISOString();
        
        const updateExpression = 'SET ' + Object.keys(updates).map(key => `#${key} = :${key}`).join(', ');
        const expressionAttributeNames = Object.keys(updates).reduce((acc, key) => {
            acc[`#${key}`] = key;
            return acc;
        }, {});
        const expressionAttributeValues = Object.keys(updates).reduce((acc, key) => {
            acc[`:${key}`] = updates[key];
            return acc;
        }, {});
        
        const result = await dynamodb.update({
            TableName: USER_TABLE_NAME,
            Key: { userId: targetUserId },
            UpdateExpression: updateExpression,
            ExpressionAttributeNames: expressionAttributeNames,
            ExpressionAttributeValues: expressionAttributeValues,
            ReturnValues: 'ALL_NEW'
        }).promise();
        
        return createResponse(200, { 
            message: 'User updated successfully',
            user: result.Attributes
        });
    } catch (error) {
        console.error('Error updating user profile:', error);
        throw error;
    }
}

async function deleteUser(targetUserId, requestingUserId, requestingUserRole) {
    try {
        // Check permissions
        if (!hasPermission(requestingUserRole, targetUserId, requestingUserId, 'delete')) {
            return createResponse(403, { 
                error: {
                    code: 'INSUFFICIENT_PERMISSIONS',
                    message: 'You do not have permission to delete users'
                }
            });
        }
        
        // Prevent self-deletion
        if (targetUserId === requestingUserId) {
            return createResponse(400, { 
                error: {
                    code: 'SELF_DELETE_FORBIDDEN',
                    message: 'Cannot delete your own account'
                }
            });
        }
        
        // Check if user exists
        const currentUser = await dynamodb.get({
            TableName: USER_TABLE_NAME,
            Key: { userId: targetUserId }
        }).promise();
        
        if (!currentUser.Item) {
            return createResponse(404, { 
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found'
                }
            });
        }
        
        // Delete from Cognito
        await cognito.adminDeleteUser({
            UserPoolId: USER_POOL_ID,
            Username: targetUserId
        }).promise();
        
        // Delete from DynamoDB
        await dynamodb.delete({
            TableName: USER_TABLE_NAME,
            Key: { userId: targetUserId }
        }).promise();
        
        return createResponse(200, { message: 'User deleted successfully' });
    } catch (error) {
        console.error('Error deleting user:', error);
        
        if (error.code === 'UserNotFoundException') {
            return createResponse(404, { 
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found in Cognito'
                }
            });
        }
        
        throw error;
    }
}

function generateTemporaryPassword() {
    const length = 12;
    const charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
    let password = '';
    
    // Ensure password meets requirements
    password += 'A'; // uppercase
    password += 'a'; // lowercase
    password += '1'; // digit
    password += '!'; // symbol
    
    // Fill the rest randomly
    for (let i = 4; i < length; i++) {
        password += charset.charAt(Math.floor(Math.random() * charset.length));
    }
    
    // Shuffle the password
    return password.split('').sort(() => 0.5 - Math.random()).join('');
}