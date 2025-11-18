// Authentication and Authorization module exports
// Provides centralized access to auth utilities

const authentication = require('./authentication');
const authorization = require('./authorization');

module.exports = {
    // Authentication utilities
    extractUserContext: authentication.extractUserContext,
    validateAuthentication: authentication.validateAuthentication,
    createAuthorizerResponse: authentication.createAuthorizerResponse,
    cognitoAuthorizer: authentication.cognitoAuthorizer,
    decodeJWT: authentication.decodeJWT,
    isTokenExpired: authentication.isTokenExpired,
    
    // Authorization utilities
    ROLES: authorization.ROLES,
    PERMISSIONS: authorization.PERMISSIONS,
    ROLE_PERMISSIONS: authorization.ROLE_PERMISSIONS,
    hasPermission: authorization.hasPermission,
    canAccessUserData: authorization.canAccessUserData,
    canApproveExpense: authorization.canApproveExpense,
    getNextApprover: authorization.getNextApprover,
    isValidRole: authorization.isValidRole,
    getRolePermissions: authorization.getRolePermissions
};