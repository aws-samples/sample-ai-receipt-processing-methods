import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../lib/utils"

const containerVariants = cva(
  "w-full mx-auto",
  {
    variants: {
      size: {
        sm: "max-w-2xl",
        md: "max-w-4xl",
        lg: "max-w-6xl",
        xl: "max-w-7xl",
        full: "max-w-none",
      },
      padding: {
        none: "",
        sm: "px-4 sm:px-6",
        md: "px-4 sm:px-6 lg:px-8",
        lg: "px-6 sm:px-8 lg:px-12",
      },
      spacing: {
        none: "",
        sm: "space-y-4",
        md: "space-y-4 sm:space-y-6",
        lg: "space-y-4 sm:space-y-6 lg:space-y-8",
        xl: "space-y-6 sm:space-y-8 lg:space-y-12",
      },
    },
    defaultVariants: {
      size: "xl",
      padding: "md",
      spacing: "md",
    },
  }
)

export interface ResponsiveContainerProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof containerVariants> {
  size?: "sm" | "md" | "lg" | "xl" | "full"
  padding?: "none" | "sm" | "md" | "lg"
  spacing?: "none" | "sm" | "md" | "lg" | "xl"
}

const ResponsiveContainer = React.forwardRef<HTMLDivElement, ResponsiveContainerProps>(
  ({ className, size, padding, spacing, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(containerVariants({ size, padding, spacing }), className)}
        {...props}
      />
    )
  }
)
ResponsiveContainer.displayName = "ResponsiveContainer"

export { ResponsiveContainer, containerVariants }