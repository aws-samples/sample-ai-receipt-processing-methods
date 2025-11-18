import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft, Menu, Bell, Sun, Moon, Monitor, ChevronDown, User, LogOut } from 'lucide-react';
import { Button } from '../ui/button';
import { StatusChip } from '../ui/status-chip';
import { toggleDarkMode, getCurrentTheme } from '../../lib/theme';

interface HeaderProps {
  user: any;
  signOut?: () => void;
  queuedCount: number;
}

const Header: React.FC<HeaderProps> = ({ user, signOut, queuedCount }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>(() => {
    const saved = localStorage.getItem('theme-mode');
    return (saved as 'light' | 'dark' | 'system') || 'system';
  });
  
  const menuRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  
  const canGoBack = location.pathname !== '/';
  
  const getPageTitle = () => {
    switch (location.pathname) {
      case '/':
        return 'Dashboard';
      case '/camera':
        return 'Capture Expense';
      case '/expenses':
        return 'My Expenses';
      case '/expenses/new':
        return 'New Expense';

      case '/profile':
        return 'Profile';
      default:
        if (location.pathname.startsWith('/expenses/')) {
          return 'Expense Details';
        }
        return 'AI Receipt Processing Demo';
    }
  };

  const navigationItems = [
    { path: '/', label: 'Dashboard' },
    { path: '/camera', label: 'Capture Expense' },
    { path: '/expenses', label: 'My Expenses' },
    { path: '/profile', label: 'Profile' },
  ];

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handle keyboard navigation
  const handleKeyDown = (event: React.KeyboardEvent, action: () => void) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      action();
    }
  };

  const handleThemeChange = (newTheme: 'light' | 'dark' | 'system') => {
    setTheme(newTheme);
    localStorage.setItem('theme-mode', newTheme);
    
    if (newTheme === 'system') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (prefersDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    } else if (newTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const getThemeIcon = () => {
    switch (theme) {
      case 'light':
        return <Sun size={16} />;
      case 'dark':
        return <Moon size={16} />;
      default:
        return <Monitor size={16} />;
    }
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b border-border mobile-safe-top" role="banner">
      {/* Skip to main content link for keyboard users */}
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      
      <div className="container mx-auto px-4">
        <div className="flex items-center justify-between h-16">
          {/* Left section */}
          <div className="flex items-center space-x-3">
            {canGoBack ? (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => navigate(-1)}
                className="touch-target"
                aria-label="Go back"
              >
                <ArrowLeft size={20} />
              </Button>
            ) : (
              <div className="relative" ref={menuRef}>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                  onKeyDown={(e) => handleKeyDown(e, () => setIsMenuOpen(!isMenuOpen))}
                  className="touch-target md:hidden"
                  aria-label="Open navigation menu"
                  aria-expanded={isMenuOpen}
                  aria-haspopup="true"
                >
                  <Menu size={20} />
                </Button>
                
                {/* Mobile Navigation Menu */}
                {isMenuOpen && (
                  <div className="absolute top-full left-0 mt-2 w-64 bg-background border border-border rounded-lg shadow-lg py-2 md:hidden" role="menu">
                    <nav role="navigation" aria-label="Main navigation">
                      {navigationItems.map((item, index) => (
                        <button
                          key={item.path}
                          onClick={() => {
                            navigate(item.path);
                            setIsMenuOpen(false);
                          }}
                          onKeyDown={(e) => handleKeyDown(e, () => {
                            navigate(item.path);
                            setIsMenuOpen(false);
                          })}
                          className={`w-full text-left px-4 py-3 text-sm hover:bg-accent hover:text-accent-foreground transition-colors touch-target ${
                            location.pathname === item.path ? 'bg-accent text-accent-foreground font-medium' : 'text-foreground'
                          }`}
                          role="menuitem"
                          tabIndex={isMenuOpen ? 0 : -1}
                          aria-current={location.pathname === item.path ? 'page' : undefined}
                        >
                          {item.label}
                        </button>
                      ))}
                    </nav>
                  </div>
                )}
              </div>
            )}
            
            {/* Brand name and page title */}
            <div className="flex items-center space-x-3">
              <h1 className="text-page-title">
                {canGoBack ? getPageTitle() : 'AI Receipt Processing Demo'}
              </h1>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center space-x-1" role="navigation" aria-label="Main navigation">
            {navigationItems.map((item) => (
              <Button
                key={item.path}
                variant={location.pathname === item.path ? "secondary" : "ghost"}
                onClick={() => navigate(item.path)}
                className="text-sm touch-target"
                aria-current={location.pathname === item.path ? 'page' : undefined}
              >
                {item.label}
              </Button>
            ))}
          </nav>
          
          {/* Right section */}
          <div className="flex items-center space-x-3">
            {/* Queued actions indicator */}
            {queuedCount > 0 && (
              <Button
                variant="ghost"
                size="icon"
                className="relative touch-target"
                aria-label={`${queuedCount} queued actions pending sync`}
                aria-describedby="queue-description"
              >
                <Bell size={18} className="text-yellow-600" />
                <span 
                  className="absolute -top-1 -right-1 bg-yellow-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center font-bold"
                  aria-hidden="true"
                >
                  {queuedCount > 9 ? '9+' : queuedCount}
                </span>
                <span id="queue-description" className="sr-only">
                  You have {queuedCount} actions waiting to sync when online
                </span>
              </Button>
            )}
            
            {/* Theme toggle */}
            <div className="relative">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  const nextTheme = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';
                  handleThemeChange(nextTheme);
                }}
                className="touch-target"
                aria-label={`Switch to ${theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light'} theme`}
              >
                {getThemeIcon()}
              </Button>
            </div>
            
            {/* User profile dropdown */}
            <div className="relative" ref={profileRef}>
              <Button
                variant="ghost"
                onClick={() => setIsProfileOpen(!isProfileOpen)}
                onKeyDown={(e) => handleKeyDown(e, () => setIsProfileOpen(!isProfileOpen))}
                className="flex items-center space-x-2 touch-target"
                aria-label="User menu"
                aria-expanded={isProfileOpen}
                aria-haspopup="true"
              >
                <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
                  <span className="text-primary-foreground font-semibold text-sm">
                    {user?.email?.[0]?.toUpperCase() || user?.username?.[0]?.toUpperCase() || 'U'}
                  </span>
                </div>
                <ChevronDown size={16} className={`transition-transform ${isProfileOpen ? 'rotate-180' : ''}`} />
              </Button>
              
              {/* Profile dropdown menu */}
              {isProfileOpen && (
                <div className="absolute top-full right-0 mt-2 w-56 bg-background border border-border rounded-lg shadow-lg py-2" role="menu" aria-labelledby="user-menu-button">
                  <div className="px-4 py-2 border-b border-border" role="presentation">
                    <p className="text-body font-medium">
                      {user?.email?.split('@')[0] || user?.username || 'User'}
                    </p>
                    <p className="text-caption">
                      {user?.email || user?.username || 'user@example.com'}
                    </p>
                  </div>
                  
                  <button
                    onClick={() => {
                      navigate('/profile');
                      setIsProfileOpen(false);
                    }}
                    onKeyDown={(e) => handleKeyDown(e, () => {
                      navigate('/profile');
                      setIsProfileOpen(false);
                    })}
                    className="w-full flex items-center space-x-2 px-4 py-2 text-sm text-foreground hover:bg-accent hover:text-accent-foreground transition-colors touch-target"
                    role="menuitem"
                    tabIndex={isProfileOpen ? 0 : -1}
                  >
                    <User size={16} aria-hidden="true" />
                    <span>Profile</span>
                  </button>
                  
                  <div className="border-t border-border my-1" role="separator" aria-hidden="true"></div>
                  
                  <button
                    onClick={() => {
                      signOut?.();
                      setIsProfileOpen(false);
                    }}
                    onKeyDown={(e) => handleKeyDown(e, () => {
                      signOut?.();
                      setIsProfileOpen(false);
                    })}
                    className="w-full flex items-center space-x-2 px-4 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors touch-target"
                    role="menuitem"
                    tabIndex={isProfileOpen ? 0 : -1}
                  >
                    <LogOut size={16} aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;