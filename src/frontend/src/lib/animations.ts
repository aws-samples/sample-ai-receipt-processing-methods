// Animation utilities for consistent motion design
import { cn } from './utils';

export type AnimationDuration = 'fast' | 'normal' | 'slow';
export type AnimationEasing = 'ease-in' | 'ease-out' | 'ease-in-out' | 'bounce';

// Animation duration mappings
export const durations = {
  fast: 'duration-150',
  normal: 'duration-200',
  slow: 'duration-300',
} as const;

// Animation easing mappings
export const easings = {
  'ease-in': 'ease-in',
  'ease-out': 'ease-out',
  'ease-in-out': 'ease-in-out',
  'bounce': 'ease-bounce',
} as const;

// Hover effect utilities
export const hoverEffects = {
  lift: 'hover:-translate-y-1 hover:shadow-md',
  scale: 'hover:scale-105',
  glow: 'hover:shadow-lg hover:shadow-primary/25',
  subtle: 'hover:bg-accent/50',
  none: '',
} as const;

// Loading state animations
export const loadingStates = {
  pulse: 'animate-pulse',
  spin: 'animate-spin',
  bounce: 'animate-bounce',
  fade: 'animate-fade-in',
} as const;

// Transition utilities
export const transitions = {
  all: 'transition-all',
  colors: 'transition-colors',
  transform: 'transition-transform',
  opacity: 'transition-opacity',
  shadow: 'transition-shadow',
} as const;

// Micro-animation classes
export const microAnimations = {
  buttonPress: 'active:scale-95 active:duration-75',
  cardHover: 'hover:-translate-y-1 hover:shadow-lg transition-all duration-200',
  iconHover: 'hover:scale-110 transition-transform duration-200',
  fadeIn: 'animate-fade-in',
  slideUp: 'animate-slide-up',
  scaleIn: 'animate-scale-in',
} as const;

// Stagger animation utility
export const staggerChildren = (delay: number = 100) => ({
  '--stagger-delay': `${delay}ms`,
});

// Reduced motion utilities
export const respectsReducedMotion = (animationClass: string) => {
  return cn(
    animationClass,
    'motion-reduce:transition-none motion-reduce:animate-none'
  );
};

// Animation composition utilities
export const createHoverAnimation = (
  effect: keyof typeof hoverEffects = 'lift',
  duration: AnimationDuration = 'normal',
  easing: AnimationEasing = 'ease-out'
) => {
  return respectsReducedMotion(
    cn(
      transitions.all,
      durations[duration],
      easings[easing],
      hoverEffects[effect]
    )
  );
};

export const createLoadingAnimation = (
  type: keyof typeof loadingStates = 'pulse'
) => {
  return respectsReducedMotion(loadingStates[type]);
};

// Focus animation utilities
export const focusAnimations = {
  ring: 'focus:ring-2 focus:ring-primary focus:ring-offset-2 transition-all duration-200',
  glow: 'focus:shadow-lg focus:shadow-primary/25 transition-shadow duration-200',
  scale: 'focus:scale-105 transition-transform duration-200',
} as const;

// Theme transition utilities
export const themeTransitions = {
  smooth: 'transition-colors duration-300 ease-in-out',
  instant: 'transition-none',
  background: 'transition-[background-color,border-color,color] duration-300 ease-in-out',
} as const;

// Performance-optimized animation classes
export const performanceOptimized = {
  willChange: 'will-change-transform',
  gpu: 'transform-gpu',
  backfaceHidden: 'backface-visibility-hidden',
} as const;

// Animation presets for common UI patterns
export const animationPresets = {
  button: cn(
    transitions.all,
    durations.normal,
    easings['ease-out'],
    microAnimations.buttonPress,
    focusAnimations.ring
  ),
  card: cn(
    transitions.all,
    durations.normal,
    easings['ease-out'],
    hoverEffects.lift,
    performanceOptimized.gpu
  ),
  fab: cn(
    transitions.all,
    durations.normal,
    easings['ease-out'],
    'hover:scale-110 active:scale-95',
    focusAnimations.ring,
    performanceOptimized.gpu
  ),
  modal: cn(
    transitions.all,
    durations.slow,
    easings['ease-out'],
    microAnimations.scaleIn
  ),
  dropdown: cn(
    transitions.all,
    durations.fast,
    easings['ease-out'],
    microAnimations.slideUp
  ),
} as const;

// Utility to check if user prefers reduced motion
export const prefersReducedMotion = () => {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
};

// Safe animation wrapper that respects user preferences
export const safeAnimate = (element: HTMLElement, animation: string, duration: number = 200) => {
  if (prefersReducedMotion()) {
    return Promise.resolve();
  }
  
  return new Promise<void>((resolve) => {
    element.classList.add(animation);
    setTimeout(() => {
      element.classList.remove(animation);
      resolve();
    }, duration);
  });
};