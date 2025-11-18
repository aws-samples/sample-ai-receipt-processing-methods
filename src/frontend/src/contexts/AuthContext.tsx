import React, { createContext, useContext, ReactNode, useEffect, useState } from 'react';
import { AuthProvider as OidcAuthProvider, useAuth as useOidcAuth } from 'react-oidc-context';
import { setTokenGetter } from '../utils/api';

// Get Cognito configuration from window.AWS_CONFIG
const getCognitoConfig = () => {
  const awsConfig = (window as any).AWS_CONFIG;
  if (!awsConfig?.region || !awsConfig?.userPoolId || !awsConfig?.userPoolClientId) {
    throw new Error('AWS_CONFIG is not properly configured. Missing region, userPoolId, or userPoolClientId.');
  }
  const region = awsConfig.region;
  const userPoolId = awsConfig.userPoolId;
  const userPoolClientId = awsConfig.userPoolClientId;

  // Don't initialize auth if config is missing
  if (!userPoolId || !userPoolClientId) {
    console.error('AWS configuration not loaded. Make sure config.js is available.');
    return null;
  }
  const baseUrl = window.location.origin;
  
  return {
    authority: `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`,
    client_id: userPoolClientId,
    redirect_uri: baseUrl,
    post_logout_redirect_uri: baseUrl,
    response_type: 'code',
    scope: 'email openid profile',
    automaticSilentRenew: true,
    loadUserInfo: true,
    // Add these settings to handle signup flow better
    silent_redirect_uri: baseUrl,
    includeIdTokenInSilentRenew: true,
    revokeAccessTokenOnSignout: true,
    // Handle callback errors more gracefully
    filterProtocolClaims: true,
    monitorSession: false, // Disable session monitoring to avoid conflicts
  };
};

interface User {
  userId: string;
  username: string;
  email?: string;
  accessToken: string;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  signIn: () => void;
  signOut: () => void;
  error: string | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const oidcAuth = useOidcAuth();
  

  
  // Transform OIDC auth to our interface
  const user: User | null = oidcAuth.user ? {
    userId: oidcAuth.user.profile.sub || '',
    username: oidcAuth.user.profile.email || oidcAuth.user.profile.preferred_username || '',
    email: oidcAuth.user.profile.email,
    accessToken: oidcAuth.user.id_token,
  } : null;

  // Set up token getter for API client - use ID token for Cognito authorizer
  useEffect(() => {
    const tokenGetter = () => {
      if (oidcAuth.user?.id_token) {
        return oidcAuth.user.id_token;
      }
      return null;
    };
    
    setTokenGetter(tokenGetter);
  }, [oidcAuth.user?.id_token]);

  const handleSignOut = () => {
    // Get the current config
    const awsConfig = (window as any).AWS_CONFIG;
    const userPoolClientId = awsConfig?.userPoolClientId;
    const cognitoDomain = awsConfig?.cognitoDomain;
    
    if (!userPoolClientId || !cognitoDomain) {
      console.error('Cannot sign out: AWS configuration not available');
      // Fallback: clear local state and redirect to home
      oidcAuth.removeUser();
      window.location.href = window.location.origin;
      return;
    }
    
    // Build logout URL according to Cognito documentation
    // https://docs.aws.amazon.com/cognito/latest/developerguide/logout-endpoint.html
    const logoutUrl = new URL(`${cognitoDomain}/logout`);
    logoutUrl.searchParams.set('client_id', userPoolClientId);
    logoutUrl.searchParams.set('logout_uri', window.location.origin);
    

    
    // Clear local OIDC state first
    oidcAuth.removeUser();
    
    // Redirect to Cognito logout
    window.location.href = logoutUrl.toString();
  };

  return {
    user,
    isLoading: oidcAuth.isLoading,
    isAuthenticated: oidcAuth.isAuthenticated,
    signIn: () => oidcAuth.signinRedirect(),
    signOut: handleSignOut,
    error: oidcAuth.error?.message || null,
  };
};

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [configReady, setConfigReady] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  
  useEffect(() => {
    let attempts = 0;
    const maxAttempts = 100; // 5 seconds max wait
    
    const waitForConfig = () => {
      attempts++;
      
      if ((window as any).AWS_CONFIG) {
        setConfigReady(true);
      } else if (attempts >= maxAttempts) {
        setConfigError('Configuration failed to load');
      } else {
        // Check again after a short delay
        setTimeout(waitForConfig, 50);
      }
    };
    
    waitForConfig();
  }, []);

  if (configError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-red-50 via-white to-orange-50 dark:from-gray-900 dark:via-gray-800 dark:to-red-900">
        <div className="text-center">
          <p className="text-red-600 dark:text-red-400 mb-4">Configuration Error: {configError}</p>
          <button 
            onClick={() => window.location.reload()}
            className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!configReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-blue-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">Loading configuration...</p>
        </div>
      </div>
    );
  }

  const cognitoConfig = getCognitoConfig();
  
  if (!cognitoConfig) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-red-50 via-white to-orange-50 dark:from-gray-900 dark:via-gray-800 dark:to-red-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-600 mx-auto mb-4"></div>
          <p className="text-red-600 dark:text-red-400">Configuration Error</p>
          <button 
            onClick={() => window.location.reload()}
            className="mt-4 bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }
  


  return (
    <OidcAuthProvider {...cognitoConfig}>
      {children}
    </OidcAuthProvider>
  );
};