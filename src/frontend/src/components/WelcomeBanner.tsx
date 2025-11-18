import React from 'react';
import { useAuth } from '../contexts/AuthContext';

interface WelcomeBannerProps {
  className?: string;
}

const WelcomeBanner: React.FC<WelcomeBannerProps> = ({ className = '' }) => {
  const { user } = useAuth();



  // Extract user name from various possible sources, prioritizing given_name
  const getUserName = () => {
    // Extract name from email or username
    if (user?.email) {
      return user.email.split('@')[0]; // Extract name from email
    }
    if (user?.username) {
      return user.username;
    }
    return 'User';
  };

  const userName = getUserName();

  return (
    <div className={`relative overflow-hidden rounded-lg bg-gradient-to-r from-primary via-primary/90 to-primary/80 p-6 sm:p-8 text-white ${className}`}>
      {/* Background decoration */}
      <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent" />
      <div className="absolute -top-4 -right-4 h-24 w-24 rounded-full bg-white/10 blur-xl" />
      <div className="absolute -bottom-6 -left-6 h-32 w-32 rounded-full bg-white/5 blur-2xl" />

      {/* Content */}
      <div className="relative z-10 space-y-2 animate-fade-in">
        <h1 className="text-xl sm:text-2xl font-semibold leading-tight">
          Welcome back, {userName}!
        </h1>
        <p className="text-sm text-white/90 leading-relaxed max-w-2xl">
          Ready to manage your expenses? Start by capturing a receipt or creating a new expense.
        </p>
      </div>

      {/* Subtle animation elements */}
      <div className="absolute top-4 right-4 h-2 w-2 rounded-full bg-white/20 animate-pulse" />
      <div className="absolute bottom-6 right-8 h-1 w-1 rounded-full bg-white/30 animate-pulse" style={{ animationDelay: '1s' }} />
    </div>
  );
};

export default WelcomeBanner;