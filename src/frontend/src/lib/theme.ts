// Enhanced theme utilities with smooth transitions
export type ThemeMode = 'light' | 'dark' | 'system';

// Check if user prefers reduced motion
const prefersReducedMotion = () => {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
};

// Add theme transition classes to document
const addThemeTransitions = () => {
  const root = document.documentElement;
  if (!prefersReducedMotion()) {
    root.style.setProperty('transition', 'background-color 300ms ease-in-out, border-color 300ms ease-in-out, color 300ms ease-in-out');
  }
};

// Remove theme transition classes
const removeThemeTransitions = () => {
  const root = document.documentElement;
  root.style.removeProperty('transition');
};

// Smooth theme transition utility
const withThemeTransition = async (callback: () => void) => {
  if (prefersReducedMotion()) {
    callback();
    return;
  }

  // Add transition styles
  addThemeTransitions();
  
  // Execute theme change
  callback();
  
  // Remove transition after animation completes
  setTimeout(() => {
    removeThemeTransitions();
  }, 300);
};

export const toggleDarkMode = async () => {
  const root = document.documentElement;
  const isDark = root.classList.contains('dark');
  
  await withThemeTransition(() => {
    if (isDark) {
      root.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    } else {
      root.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    }
  });
};

export const setTheme = async (theme: ThemeMode) => {
  const root = document.documentElement;
  
  await withThemeTransition(() => {
    // Remove existing theme class
    root.classList.remove('dark');
    
    if (theme === 'dark') {
      root.classList.add('dark');
    } else if (theme === 'system') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (prefersDark) {
        root.classList.add('dark');
      }
    }
    
    // Store the theme preference
    localStorage.setItem('theme-mode', theme);
  });
};

export const initializeTheme = () => {
  const savedTheme = localStorage.getItem('theme-mode') as ThemeMode;
  const legacyTheme = localStorage.getItem('theme'); // Support legacy theme storage
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  
  let themeToApply: ThemeMode = 'system';
  
  if (savedTheme) {
    themeToApply = savedTheme;
  } else if (legacyTheme) {
    themeToApply = legacyTheme as ThemeMode;
    // Migrate legacy theme to new format
    localStorage.setItem('theme-mode', legacyTheme);
    localStorage.removeItem('theme');
  }
  
  // Apply theme without transition on initial load
  const root = document.documentElement;
  root.classList.remove('dark');
  
  if (themeToApply === 'dark') {
    root.classList.add('dark');
  } else if (themeToApply === 'system' && prefersDark) {
    root.classList.add('dark');
  }
  
  localStorage.setItem('theme-mode', themeToApply);
  
  // Listen for system theme changes with smooth transitions
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    const currentTheme = localStorage.getItem('theme-mode') as ThemeMode;
    if (currentTheme === 'system') {
      setTheme('system');
    }
  });
};

export const getCurrentTheme = (): 'light' | 'dark' => {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
};

export const getThemeMode = (): ThemeMode => {
  return (localStorage.getItem('theme-mode') as ThemeMode) || 'system';
};

// Theme transition event emitter for components that need to react to theme changes
export const createThemeChangeEvent = (theme: 'light' | 'dark') => {
  const event = new CustomEvent('themechange', { 
    detail: { theme } 
  });
  window.dispatchEvent(event);
};

// Enhanced setTheme with event emission
export const setThemeWithEvent = async (theme: ThemeMode) => {
  await setTheme(theme);
  createThemeChangeEvent(getCurrentTheme());
};

// Utility to get theme-aware colors
export const getThemeAwareColor = (lightColor: string, darkColor: string): string => {
  return getCurrentTheme() === 'dark' ? darkColor : lightColor;
};

// CSS custom property updater for dynamic theme values
export const updateThemeCustomProperties = (properties: Record<string, string>) => {
  const root = document.documentElement;
  Object.entries(properties).forEach(([property, value]) => {
    root.style.setProperty(`--${property}`, value);
  });
};