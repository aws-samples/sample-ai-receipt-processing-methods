import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "../../lib/utils"
import { animationPresets, respectsReducedMotion, microAnimations, performanceOptimized } from "../../lib/animations"

const cardVariants = cva(
  cn(
    "rounded-lg border bg-card text-card-foreground shadow-sm",
    "transition-all duration-200 ease-out",
    performanceOptimized.gpu
  ),
  {
    variants: {
      hover: {
        true: cn(
          "cursor-pointer mobile-tap",
          "hover:shadow-lg hover:-translate-y-1 hover:border-primary/20",
          respectsReducedMotion("active:scale-[0.98] active:duration-75"),
          "focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2"
        ),
        false: "",
      },
      padding: {
        none: "",
        sm: "p-3 sm:p-4",
        md: "p-4 sm:p-6",
        lg: "p-6 sm:p-8",
      },
      variant: {
        default: "",
        elevated: "shadow-md hover:shadow-xl",
        outlined: "border-2 hover:border-primary/30",
        ghost: "border-transparent bg-transparent hover:bg-accent/50",
      },
    },
    defaultVariants: {
      hover: false,
      padding: "md",
      variant: "default",
    },
  }
)

export interface CardProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof cardVariants> {
  hover?: boolean
  loading?: boolean
}

const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, hover, padding, variant, loading = false, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        cardVariants({ hover, padding, variant }),
        loading && respectsReducedMotion("animate-pulse"),
        className
      )}
      {...props}
    >
      {loading ? (
        <div className="space-y-3">
          <div className="h-4 bg-muted rounded animate-pulse" />
          <div className="h-4 bg-muted rounded animate-pulse w-3/4" />
          <div className="h-4 bg-muted rounded animate-pulse w-1/2" />
        </div>
      ) : (
        children
      )}
    </div>
  )
)
Card.displayName = "Card"

const CardHeader = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("flex flex-col space-y-1.5 p-4 sm:p-6", className)} {...props} />
))
CardHeader.displayName = "CardHeader"

const CardTitle = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn(
      "text-2xl font-semibold leading-none tracking-tight",
      className
    )}
    {...props}
  />
))
CardTitle.displayName = "CardTitle"

const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
))
CardDescription.displayName = "CardDescription"

const CardContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("p-4 pt-0 sm:p-6 sm:pt-0", className)} {...props} />
))
CardContent.displayName = "CardContent"

const CardFooter = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex items-center p-4 pt-0 sm:p-6 sm:pt-0", className)}
    {...props}
  />
))
CardFooter.displayName = "CardFooter"

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent }