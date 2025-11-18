import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../lib/utils"
import { useHapticFeedback } from "../../hooks/useMobileInteractions"

const mobileButtonVariants = cva(
  "inline-flex items-center justify-center font-semibold transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary disabled:opacity-50 disabled:cursor-not-allowed touch-target-lg mobile-tap active:scale-95",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm hover:shadow-md",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-border",
        outline: "border border-border bg-background hover:bg-accent hover:text-accent-foreground",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
      },
      size: {
        sm: "h-12 px-4 text-sm rounded-lg",
        md: "h-14 px-6 text-base rounded-xl",
        lg: "h-16 px-8 text-lg rounded-2xl",
        icon: "h-12 w-12 rounded-lg",
      },
      fullWidth: {
        true: "w-full",
        false: "",
      },
      haptic: {
        true: "",
        false: "",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
      fullWidth: false,
      haptic: true,
    },
  }
)

export interface MobileButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof mobileButtonVariants> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "destructive"
  size?: "sm" | "md" | "lg" | "icon"
  fullWidth?: boolean
  haptic?: boolean
  loading?: boolean
  loadingText?: string
}

const MobileButton = React.forwardRef<HTMLButtonElement, MobileButtonProps>(
  ({ 
    className, 
    variant, 
    size, 
    fullWidth, 
    haptic = true, 
    loading = false, 
    loadingText,
    children, 
    onClick,
    disabled,
    ...props 
  }, ref) => {
    const { lightTap } = useHapticFeedback()

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (disabled || loading) return
      
      if (haptic) {
        lightTap()
      }
      
      onClick?.(e)
    }

    return (
      <button
        ref={ref}
        className={cn(mobileButtonVariants({ variant, size, fullWidth }), className)}
        onClick={handleClick}
        disabled={disabled || loading}
        {...props}
      >
        {loading ? (
          <div className="flex items-center space-x-2">
            <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
            <span>{loadingText || "Loading..."}</span>
          </div>
        ) : (
          children
        )}
      </button>
    )
  }
)
MobileButton.displayName = "MobileButton"

export { MobileButton, mobileButtonVariants }