// Authorization utilities for role-based access control
// Implements the authorization logic defined in requirements 4.1, 4.2, 4.3

const ROLES = {
    EMPLOYEE: 'employee',
    MANAGER: 'manager',
    APPROVER: 'approver',
    ADMIN: 'admin'
};

const PERMISSIONS = {
    // User management permissions
    VIEW_OWN_PROFILE: 'view_own_profile',
    UPDATE_OWN_PROFILE: 'update_own_profile',
    VIEW_USER_PROFILE: 'view_user_profile',
    UPDATE_USER_PROFILE: 'update_user_profile',
    CREATE_USER: 'create_user',
    DELETE_USER: 'delete_user',
    LIST_USERS: 'list_users',
    
    // Expense permissions
    CREATE_EXPENSE: 'create_expense',
    VIEW_OWN_EXPENSES: 'view_own_expenses',
    UPDATE_OWN_EXPENSES: 'update_own_expenses',
    DELETE_OWN_EXPENSES: 'delete_own_expenses',
    VIEW_TEAM_EXPENSES: 'view_team_expenses',
    APPROVE_EXPENSES: 'approve_expenses',
    REJECT_EXPENSES: 'reject_expenses',
    
    // System permissions
    MANAGE_APPROVAL_WORKFLOWS: 'manage_approval_workflows',
    VIEW_SYSTEM_REPORTS: 'view_system_reports',
    MANAGE_SYSTEM_CONFIG: 'manage_system_config'
};

// Role-based permission matrix
const ROLE_PERMISSIONS = {
    [ROLES.EMPLOYEE]: [
        PERMISSIONS.VIEW_OWN_PROFILE,
        PERMISSIONS.UPDATE_OWN_PROFILE,
        PERMISSIONS.CREATE_EXPENSE,
        PERMISSIONS.VIEW_OWN_EXPENSES,
        PERMISSIONS.UPDATE_OWN_EXPENSES,
        PERMISSIONS.DELETE_OWN_EXPENSES
    ],
    [ROLES.MANAGER]: [
        PERMISSIONS.VIEW_OWN_PROFILE,
        PERMISSIONS.UPDATE_OWN_PROFILE,
        PERMISSIONS.CREATE_EXPENSE,
        PERMISSIONS.VIEW_OWN_EXPENSES,
        PERMISSIONS.UPDATE_OWN_EXPENSES,
        PERMISSIONS.DELETE_OWN_EXPENSES,
        PERMISSIONS.VIEW_USER_PROFILE,
        PERMISSIONS.LIST_USERS,
        PERMISSIONS.VIEW_TEAM_EXPENSES,
        PERMISSIONS.APPROVE_EXPENSES,
        PERMISSIONS.REJECT_EXPENSES
    ],
    [ROLES.APPROVER]: [
        PERMISSIONS.VIEW_OWN_PROFILE,
        PERMISSIONS.UPDATE_OWN_PROFILE,
        PERMISSIONS.CREATE_EXPENSE,
        PERMISSIONS.VIEW_OWN_EXPENSES,
        PERMISSIONS.UPDATE_OWN_EXPENSES,
        PERMISSIONS.DELETE_OWN_EXPENSES,
        PERMISSIONS.VIEW_USER_PROFILE,
        PERMISSIONS.LIST_USERS,
        PERMISSIONS.VIEW_TEAM_EXPENSES,
        PERMISSIONS.APPROVE_EXPENSES,
        PERMISSIONS.REJECT_EXPENSES,
        PERMISSIONS.MANAGE_APPROVAL_WORKFLOWS
    ],
    [ROLES.ADMIN]: [
        // Admins have all permissions
        ...Object.values(PERMISSIONS)
    ]
};

/**
 * Check if a user has a specific permission
 * @param {string} userRole - The user's role
 * @param {string} permission - The permission to check
 * @returns {boolean} - Whether the user has the permission
 */
function hasPermission(userRole, permission) {
    if (!userRole || !permission) {
        return false;
    }
    
    const rolePermissions = ROLE_PERMISSIONS[userRole];
    if (!rolePermissions) {
        return false;
    }
    
    return rolePermissions.includes(permission);
}

/**
 * Check if a user can access another user's data
 * @param {string} requestingUserRole - The role of the user making the request
 * @param {string} requestingUserId - The ID of the user making the request
 * @param {string} targetUserId - The ID of the user being accessed
 * @param {string} targetUserManagerId - The manager ID of the target user
 * @param {string} permission - The specific permission being checked
 * @returns {boolean} - Whether access is allowed
 */
function canAccessUserData(requestingUserRole, requestingUserId, targetUserId, targetUserManagerId, permission) {
    // Users can always access their own data
    if (requestingUserId === targetUserId) {
        // Map user-specific permissions to own permissions
        if (permission === PERMISSIONS.VIEW_USER_PROFILE) {
            return hasPermission(requestingUserRole, PERMISSIONS.VIEW_OWN_PROFILE);
        }
        if (permission === PERMISSIONS.UPDATE_USER_PROFILE) {
            return hasPermission(requestingUserRole, PERMISSIONS.UPDATE_OWN_PROFILE);
        }
        // For other permissions, check directly
        return hasPermission(requestingUserRole, permission);
    }
    
    // Admins can access any user's data
    if (requestingUserRole === ROLES.ADMIN) {
        return hasPermission(requestingUserRole, permission);
    }
    
    // Managers can access their team members' data
    if (requestingUserRole === ROLES.MANAGER && targetUserManagerId === requestingUserId) {
        return hasPermission(requestingUserRole, permission);
    }
    
    // Approvers can view user profiles for approval purposes
    if (requestingUserRole === ROLES.APPROVER && permission === PERMISSIONS.VIEW_USER_PROFILE) {
        return true;
    }
    
    return false;
}

/**
 * Check if a user can approve expenses based on amount and hierarchy
 * @param {string} userRole - The user's role
 * @param {number} expenseAmount - The expense amount
 * @param {object} approvalRules - The approval rules configuration
 * @returns {boolean} - Whether the user can approve this expense
 */
function canApproveExpense(userRole, expenseAmount, approvalRules = {}) {
    if (!hasPermission(userRole, PERMISSIONS.APPROVE_EXPENSES)) {
        return false;
    }
    
    // Default approval limits by role
    const defaultLimits = {
        [ROLES.MANAGER]: 1000,
        [ROLES.APPROVER]: 5000,
        [ROLES.ADMIN]: Infinity
    };
    
    const limits = { ...defaultLimits, ...approvalRules };
    const userLimit = limits[userRole] || 0;
    
    return expenseAmount <= userLimit;
}

/**
 * Get the next approver in the hierarchy for an expense
 * @param {number} expenseAmount - The expense amount
 * @param {string} submitterManagerId - The submitter's manager ID
 * @param {object} approvalRules - The approval rules configuration
 * @returns {object} - The next approver information
 */
function getNextApprover(expenseAmount, submitterManagerId, approvalRules = {}) {
    const defaultLimits = {
        [ROLES.MANAGER]: 1000,
        [ROLES.APPROVER]: 5000
    };
    
    const limits = { ...defaultLimits, ...approvalRules };
    
    // If amount is within manager limit and manager exists, route to manager
    if (expenseAmount <= limits[ROLES.MANAGER] && submitterManagerId) {
        return {
            approverId: submitterManagerId,
            approverRole: ROLES.MANAGER,
            reason: 'Within manager approval limit'
        };
    }
    
    // If amount is within approver limit, route to approver
    if (expenseAmount <= limits[ROLES.APPROVER]) {
        return {
            approverRole: ROLES.APPROVER,
            reason: 'Requires approver for amount over manager limit'
        };
    }
    
    // High amounts require admin approval
    return {
        approverRole: ROLES.ADMIN,
        reason: 'High amount requires admin approval'
    };
}

/**
 * Validate user role
 * @param {string} role - The role to validate
 * @returns {boolean} - Whether the role is valid
 */
function isValidRole(role) {
    return Object.values(ROLES).includes(role);
}

/**
 * Get all permissions for a role
 * @param {string} role - The user role
 * @returns {string[]} - Array of permissions
 */
function getRolePermissions(role) {
    return ROLE_PERMISSIONS[role] || [];
}

module.exports = {
    ROLES,
    PERMISSIONS,
    ROLE_PERMISSIONS,
    hasPermission,
    canAccessUserData,
    canApproveExpense,
    getNextApprover,
    isValidRole,
    getRolePermissions
};