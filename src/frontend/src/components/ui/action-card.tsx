import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../lib/utils"
import { respectsReducedMotion, performanceOptimized } from "../../lib/animations"

const actionCardVariants = cva(
  cn(
    "group relative flex flex-col items-center justify-center gap-3 rounded-lg border text-center",
    "transition-all duration-200 ease-out",
    "focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary",
    "touch-target-lg cursor-pointer mobile-tap",
    performanceOptimized.gpu,
    respectsReducedMotion("active:scale-[0.98] active:duration-75")
  ),
  {
    variants: {
      variant: {
        solid: cn(
          "bg-primary text-primary-foreground border-primary shadow-sm",
          "hover:bg-primary/90 hover:shadow-lg hover:-translate-y-1 hover:scale-[1.02]",
          "active:translate-y-0 active:scale-[0.98] active:shadow-md"
        ),
        outlined: cn(
          "bg-card text-card-foreground border-border shadow-sm",
          "hover:bg-accent hover:text-accent-foreground hover:border-primary/50",
          "hover:shadow-lg hover:-translate-y-1 hover:scale-[1.02]",
          "active:translate-y-0 active:scale-[0.98] active:shadow-md"
        ),
      },
      size: {
        sm: "p-3 sm:p-4 gap-2 min-h-[120px] sm:min-h-[130px]",
        md: "p-4 sm:p-6 gap-3 min-h-[140px] sm:min-h-[160px]",
        lg: "p-6 sm:p-8 gap-4 min-h-[160px] sm:min-h-[180px]",
      },
    },
    defaultVariants: {
      variant: "outlined",
      size: "md",
    },
  }
)

export interface ActionCardProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof actionCardVariants> {
  title: string
  description?: string
  icon: React.ReactNode
  variant?: "solid" | "outlined"
  size?: "sm" | "md" | "lg"
}

const ActionCard = React.forwardRef<HTMLButtonElement, ActionCardProps>(
  ({ className, title, description, icon, variant, size, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(actionCardVariants({ variant, size }), className)}
        type="button"
        {...props}
      >
        <div className="flex flex-col items-center gap-3 w-full">
          <div className={cn(
            "flex-shrink-0 transition-all duration-200 ease-out",
            respectsReducedMotion("group-hover:scale-110 group-hover:rotate-3"),
            "group-active:scale-95"
          )} aria-hidden="true">
            {icon}
          </div>
          <div className="space-y-1">
            <h3 className="font-semibold text-sm sm:text-base leading-tight">
              {title}
            </h3>
            {description && (
              <p className="text-xs sm:text-sm opacity-80 leading-relaxed">
                {description}
              </p>
            )}
          </div>
        </div>
      </button>
    )
  }
)
ActionCard.displayName = "ActionCard"

export { ActionCard, actionCardVariants }