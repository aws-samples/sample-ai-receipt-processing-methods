import React, { useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { setTokenGetter } from '../utils/api';
import { ReceiptUploader } from '../utils/s3-upload';

/**
 * Component that integrates the auth context with the API client
 * This ensures the API client always has access to the current access token
 */
export const AuthIntegration: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const auth = useAuth();

  useEffect(() => {
    // Set up the token getter for both API client and S3 upload service
    const tokenGetter = () => {
      if (auth.user?.accessToken) {
        return auth.user.accessToken;
      }
      return null;
    };

    setTokenGetter(tokenGetter);
    ReceiptUploader.setTokenGetter(tokenGetter);
  }, [auth.user?.accessToken]);

  // Handle authentication state changes
  useEffect(() => {
    if (auth.error) {
      console.error('🔐 Authentication error:', auth.error);
    }
    
    if (auth.isAuthenticated) {
      // User authenticated successfully
    } else if (!auth.isLoading) {
      console.log('🔐 User not authenticated');
    }
  }, [auth.isAuthenticated, auth.isLoading, auth.error, auth.user]);

  return <>{children}</>;
};