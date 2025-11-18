import { useEffect, useState } from 'react';
import { useTheme } from '../contexts/ThemeContext';
import { prefersReducedMotion } from '../lib/animations';

interface ThemeAnimationOptions {
  duration?: number;
  easing?: string;
  onTransitionStart?: () => void;
  onTransitionEnd?: () => void;
}

export const useThemeAnimation = (options: ThemeAnimationOptions = {}) => {
  const { theme, isTransitioning } = useTheme();
  const [animationState, setAnimationState] = useState<'idle' | 'transitioning'>('idle');
  
  const {
    duration = 300,
    easing = 'ease-in-out',
    onTransitionStart,
    onTransitionEnd
  } = options;

  useEffect(() => {
    if (isTransitioning) {
      setAnimationState('transitioning');
      onTransitionStart?.();
      
      const timer = setTimeout(() => {
        setAnimationState('idle');
        onTransitionEnd?.();
      }, duration);
      
      return () => clearTimeout(timer);
    }
  }, [isTransitioning, duration, onTransitionStart, onTransitionEnd]);

  const getTransitionStyles = () => {
    if (prefersReducedMotion()) {
      return {};
    }
    
    return {
      transition: `background-color ${duration}ms ${easing}, border-color ${duration}ms ${easing}, color ${duration}ms ${easing}, box-shadow ${duration}ms ${easing}`,
    };
  };

  const getAnimationClasses = () => {
    const classes = ['theme-transition'];
    
    if (animationState === 'transitioning') {
      classes.push('theme-transitioning');
    }
    
    return classes.join(' ');
  };

  return {
    theme,
    isTransitioning: animationState === 'transitioning',
    transitionStyles: getTransitionStyles(),
    animationClasses: getAnimationClasses(),
  };
};

// Hook for theme-aware color transitions
export const useThemeColors = () => {
  const { theme } = useTheme();
  
  const getColor = (lightColor: string, darkColor: string) => {
    return theme === 'dark' ? darkColor : lightColor;
  };
  
  const getColorWithOpacity = (lightColor: string, darkColor: string, opacity: number) => {
    const color = getColor(lightColor, darkColor);
    return `${color}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`;
  };
  
  return {
    theme,
    getColor,
    getColorWithOpacity,
  };
};

// Hook for theme transition events
export const useThemeTransitionEvents = () => {
  const [isTransitioning, setIsTransitioning] = useState(false);
  
  useEffect(() => {
    const handleTransitionStart = () => setIsTransitioning(true);
    const handleTransitionEnd = () => setIsTransitioning(false);
    
    window.addEventListener('themetransitionstart', handleTransitionStart);
    window.addEventListener('themetransitionend', handleTransitionEnd);
    
    return () => {
      window.removeEventListener('themetransitionstart', handleTransitionStart);
      window.removeEventListener('themetransitionend', handleTransitionEnd);
    };
  }, []);
  
  return { isTransitioning };
};