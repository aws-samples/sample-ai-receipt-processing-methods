import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { ThemeMode, setThemeWithEvent, initializeTheme, getCurrentTheme, getThemeMode, createThemeChangeEvent } from '../lib/theme';
import { themeTransitions, prefersReducedMotion } from '../lib/animations';

interface ThemeContextType {
  theme: 'light' | 'dark';
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  isTransitioning: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

interface ThemeProviderProps {
  children: ReactNode;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({ children }) => {
  const [theme, setThemeState] = useState<'light' | 'dark'>('light');
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const [isTransitioning, setIsTransitioning] = useState(false);

  useEffect(() => {
    // Initialize theme on mount
    initializeTheme();
    setThemeState(getCurrentTheme());
    setThemeModeState(getThemeMode());

    // Listen for custom theme change events
    const handleThemeChange = (event: CustomEvent) => {
      setThemeState(event.detail.theme);
    };

    window.addEventListener('themechange', handleThemeChange as EventListener);

    // Listen for system theme changes
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = () => {
      if (getThemeMode() === 'system') {
        handleThemeTransition(async () => {
          await setThemeWithEvent('system');
          setThemeState(getCurrentTheme());
        });
      }
    };

    mediaQuery.addEventListener('change', handleSystemThemeChange);
    
    return () => {
      window.removeEventListener('themechange', handleThemeChange as EventListener);
      mediaQuery.removeEventListener('change', handleSystemThemeChange);
    };
  }, []);

  const handleThemeTransition = async (themeChangeCallback: () => Promise<void>) => {
    if (prefersReducedMotion()) {
      await themeChangeCallback();
      return;
    }

    setIsTransitioning(true);
    
    // Execute theme change with built-in transition
    await themeChangeCallback();

    // Wait for transition to complete
    setTimeout(() => {
      setIsTransitioning(false);
    }, 300);
  };

  const setThemeMode = (mode: ThemeMode) => {
    handleThemeTransition(async () => {
      await setThemeWithEvent(mode);
      setThemeModeState(mode);
      setThemeState(getCurrentTheme());
    });
  };

  const toggleTheme = () => {
    const currentMode = getThemeMode();
    let newMode: ThemeMode;

    if (currentMode === 'system') {
      newMode = getCurrentTheme() === 'dark' ? 'light' : 'dark';
    } else {
      newMode = currentMode === 'light' ? 'dark' : 'light';
    }

    setThemeMode(newMode);
  };

  const value: ThemeContextType = {
    theme,
    themeMode,
    setThemeMode,
    toggleTheme,
    isTransitioning,
  };

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};