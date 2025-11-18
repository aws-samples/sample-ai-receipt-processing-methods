import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { ThemeProvider } from './contexts/ThemeContext';
import { useAuth } from './contexts/AuthContext';
import { AuthIntegration } from './components/AuthIntegration';
import Layout from './components/Layout/Layout';
import { createRouteComponent } from './utils/lazyLoading';

// Lazy load pages for better performance
const Dashboard = createRouteComponent(() => import('./pages/Dashboard'));
const CameraCapture = createRouteComponent(() => import('./pages/CameraCapture'));
const ExpenseList = createRouteComponent(() => import('./pages/ExpenseList'));
const ExpenseDetail = createRouteComponent(() => import('./pages/ExpenseDetail'));
const CreateExpense = createRouteComponent(() => import('./pages/CreateExpense'));

const Profile = createRouteComponent(() => import('./pages/Profile'));

const AppContent: React.FC = () => {
  const auth = useAuth();

  // Log app initialization
  React.useEffect(() => {
    console.log('AI Receipt Processing Demo application initialized');
  }, []);

  // Handle authentication states
  if (auth.isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  if (auth.error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-red-50 via-white to-orange-50 dark:from-gray-900 dark:via-gray-800 dark:to-red-900">
        <div className="max-w-md w-full">
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-3xl shadow-2xl border border-white/20 dark:border-gray-700/20 p-8">
            <div className="text-center">
              <div className="flex flex-col items-center mb-6">
                <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-4">
                  AI Receipt Processing Demo
                </h2>
              </div>
              <p className="text-red-600 dark:text-red-400 mb-6">Authentication Error: {auth.error}</p>
              <button 
                onClick={auth.signIn}
                className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white px-6 py-3 rounded-2xl font-semibold shadow-lg hover:shadow-xl transition-all duration-300"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!auth.isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-blue-900">
        <div className="max-w-md w-full space-y-8">
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-3xl shadow-2xl border border-white/20 dark:border-gray-700/20 p-8">
            <div className="text-center">
              <div className="flex flex-col items-center mb-8">
                <h2 className="text-4xl font-bold text-gray-900 dark:text-white mb-6">
                  AI Receipt Processing Demo
                </h2>
              </div>
              <p className="text-gray-600 dark:text-gray-300 mb-8">
                Please sign in to continue
              </p>
            </div>
            <div className="text-center">
              <button
                onClick={auth.signIn}
                className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white px-6 py-4 rounded-2xl font-semibold text-lg shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:scale-[1.02] hover:-translate-y-1"
              >
                Sign In
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/camera" element={<CameraCapture />} />
        <Route path="/expenses" element={<ExpenseList />} />
        <Route path="/expenses/new" element={<CreateExpense />} />
        <Route path="/expenses/:id" element={<ExpenseDetail />} />

        <Route path="/profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
};

const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthIntegration>
        <AppContent />
      </AuthIntegration>
      <Toaster
        position="top-center"
        toastOptions={{
          duration: 4000,
          className: 'theme-transition',
          style: {
            background: 'hsl(var(--card))',
            color: 'hsl(var(--card-foreground))',
            border: '1px solid hsl(var(--border))',
            borderRadius: '12px',
            padding: '12px 16px',
            fontSize: '14px',
            fontWeight: '500',
            boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
            transition: 'all 300ms ease-in-out',
          },
          success: {
            style: {
              background: 'hsl(142 76% 36%)',
              color: 'hsl(355.7 100% 97.3%)',
              border: '1px solid hsl(142 76% 36%)',
            },
          },
          error: {
            style: {
              background: 'hsl(0 84.2% 60.2%)',
              color: 'hsl(210 40% 98%)',
              border: '1px solid hsl(0 84.2% 60.2%)',
            },
          },
        }}
      />
      
      {/* Live region for screen reader announcements */}
      <div aria-live="polite" aria-atomic="true" className="sr-only" id="live-region"></div>
      <div aria-live="assertive" aria-atomic="true" className="sr-only" id="live-region-assertive"></div>
    </ThemeProvider>
  );
};

export default App;