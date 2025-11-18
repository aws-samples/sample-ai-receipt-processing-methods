import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../lib/utils"

const gridVariants = cva(
  "grid",
  {
    variants: {
      columns: {
        1: "grid-cols-1",
        2: "grid-cols-1 sm:grid-cols-2",
        3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
        4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
        auto: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
        actions: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
        stats: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
      },
      gap: {
        sm: "gap-3 sm:gap-4",
        md: "gap-4 sm:gap-6",
        lg: "gap-6 sm:gap-8",
      },
      responsive: {
        true: "mobile-gap tablet-gap desktop-gap",
        false: "",
      },
    },
    defaultVariants: {
      columns: "auto",
      gap: "md",
      responsive: true,
    },
  }
)

export interface ResponsiveGridProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof gridVariants> {
  columns?: 1 | 2 | 3 | 4 | "auto" | "actions" | "stats"
  gap?: "sm" | "md" | "lg"
  responsive?: boolean
}

const ResponsiveGrid = React.forwardRef<HTMLDivElement, ResponsiveGridProps>(
  ({ className, columns, gap, responsive, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(gridVariants({ columns, gap, responsive }), className)}
        {...props}
      />
    )
  }
)
ResponsiveGrid.displayName = "ResponsiveGrid"

export { ResponsiveGrid, gridVariants }