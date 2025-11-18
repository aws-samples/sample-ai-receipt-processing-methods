import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from 'react-query';
import './index.css';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
import { initializeTheme } from './lib/theme';

// Import logger early to ensure it's available
import './utils/logger';

// Create React Query client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 3,
      staleTime: 5 * 60 * 1000, // 5 minutes
      cacheTime: 10 * 60 * 1000, // 10 minutes
    },
  },
});

// Initialize app
const initializeApp = () => {
  try {
    console.log('%c🎯 MAIN.TSX STARTING', 'color: #3B82F6; font-weight: bold; font-size: 14px;');
    console.log('📅 Timestamp:', new Date().toISOString());
    
    // Initialize theme before rendering
    initializeTheme();
    
    console.log('App initialized successfully');
  } catch (error) {
    console.error('Failed to initialize app:', error);
  }

  // Render the app
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </React.StrictMode>
  );
};

// Initialize the app
initializeApp();