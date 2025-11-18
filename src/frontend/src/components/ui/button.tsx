import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "../../lib/utils"
import { animationPresets, respectsReducedMotion, microAnimations } from "../../lib/animations"

const buttonVariants = cva(
  cn(
    "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium",
    "ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
    "disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed",
    "touch-target transition-all duration-200 ease-out",
    respectsReducedMotion(microAnimations.buttonPress)
  ),
  {
    variants: {
      variant: {
        default: cn(
          "bg-primary text-primary-foreground shadow-sm",
          "hover:bg-primary/90 hover:shadow-md hover:-translate-y-0.5",
          "active:translate-y-0 active:shadow-sm"
        ),
        destructive: cn(
          "bg-destructive text-destructive-foreground shadow-sm",
          "hover:bg-destructive/90 hover:shadow-md hover:-translate-y-0.5",
          "active:translate-y-0 active:shadow-sm"
        ),
        outline: cn(
          "border border-input bg-background shadow-sm",
          "hover:bg-accent hover:text-accent-foreground hover:border-accent-foreground/20 hover:shadow-md hover:-translate-y-0.5",
          "active:translate-y-0 active:shadow-sm"
        ),
        secondary: cn(
          "bg-secondary text-secondary-foreground shadow-sm",
          "hover:bg-secondary/80 hover:shadow-md hover:-translate-y-0.5",
          "active:translate-y-0 active:shadow-sm"
        ),
        ghost: cn(
          "hover:bg-accent hover:text-accent-foreground",
          "hover:shadow-sm hover:-translate-y-0.5",
          "active:translate-y-0"
        ),
        link: cn(
          "text-primary underline-offset-4",
          "hover:underline hover:text-primary/80"
        ),
      },
      size: {
        default: "h-10 px-4 py-2 min-w-[44px]",
        sm: "h-9 rounded-md px-3 text-xs min-w-[36px]",
        lg: "h-11 rounded-md px-8 text-base min-w-[48px]",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
  loading?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, children, disabled, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    const isDisabled = disabled || loading
    
    return (
      <Comp
        className={cn(
          buttonVariants({ variant, size }),
          loading && "cursor-wait",
          className
        )}
        ref={ref}
        disabled={isDisabled}
        {...props}
      >
        {loading ? (
          <div className="flex items-center gap-2">
            <div className={cn(
              "w-4 h-4 border-2 border-current border-t-transparent rounded-full",
              respectsReducedMotion("animate-spin")
            )} />
            <span className={respectsReducedMotion("animate-pulse")}>
              Loading...
            </span>
          </div>
        ) : (
          children
        )}
      </Comp>
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }