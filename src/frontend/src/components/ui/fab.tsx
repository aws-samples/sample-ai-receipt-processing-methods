import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../lib/utils"
import { respectsReducedMotion, performanceOptimized } from "../../lib/animations"

const fabVariants = cva(
  cn(
    "fixed z-50 flex items-center justify-center rounded-full shadow-lg",
    "transition-all duration-200 ease-out",
    "focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary",
    "touch-target-xl mobile-tap",
    performanceOptimized.gpu,
    respectsReducedMotion("active:scale-95 active:duration-75"),
    "hover:scale-110 hover:shadow-xl hover:-translate-y-1"
  ),
  {
    variants: {
      size: {
        sm: "h-12 w-12 sm:h-14 sm:w-14",
        md: "h-14 w-14 sm:h-16 sm:w-16",
        lg: "h-16 w-16 sm:h-18 sm:w-18",
      },
      position: {
        "bottom-right": "bottom-4 right-4 sm:bottom-6 sm:right-6 lg:bottom-8 lg:right-8",
        "bottom-left": "bottom-4 left-4 sm:bottom-6 sm:left-6 lg:bottom-8 lg:left-8",
        "bottom-center": "bottom-4 left-1/2 -translate-x-1/2 sm:bottom-6 lg:bottom-8",
      },
      variant: {
        primary: cn(
          "bg-primary text-primary-foreground shadow-primary/25 shadow-xl",
          "hover:bg-primary/90 hover:shadow-primary/40 hover:shadow-2xl"
        ),
        secondary: cn(
          "bg-secondary text-secondary-foreground shadow-xl",
          "hover:bg-secondary/80 hover:shadow-2xl"
        ),
        accent: cn(
          "bg-accent text-accent-foreground shadow-xl",
          "hover:bg-accent/80 hover:shadow-2xl"
        ),
      },
    },
    defaultVariants: {
      size: "md",
      position: "bottom-right",
      variant: "primary",
    },
  }
)

export interface FABProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof fabVariants> {
  icon: React.ReactNode
  ariaLabel: string
  position?: "bottom-right" | "bottom-left" | "bottom-center"
  size?: "sm" | "md" | "lg"
  variant?: "primary" | "secondary" | "accent"
}

const FAB = React.forwardRef<HTMLButtonElement, FABProps>(
  ({ className, icon, ariaLabel, position, size, variant, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(fabVariants({ size, position, variant }), "group", className)}
        aria-label={ariaLabel}
        type="button"
        {...props}
      >
        <span className={cn(
          "flex items-center justify-center transition-transform duration-200",
          respectsReducedMotion("group-hover:rotate-12 group-active:scale-90")
        )} aria-hidden="true">
          {icon}
        </span>
      </button>
    )
  }
)
FAB.displayName = "FAB"

export { FAB, fabVariants }