import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../lib/utils"

const statusChipVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full font-medium transition-colors",
  {
    variants: {
      status: {
        online: "bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400",
        offline: "bg-gray-100 text-gray-800 dark:bg-gray-900/20 dark:text-gray-400",
        processing: "bg-blue-100 text-blue-800 dark:bg-blue-900/20 dark:text-blue-400",
        submitted: "bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400",
      },
      size: {
        sm: "px-2 py-1 text-xs",
        md: "px-2.5 py-1.5 text-sm",
        lg: "px-3 py-2 text-base",
      },
    },
    defaultVariants: {
      status: "online",
      size: "md",
    },
  }
)

export interface StatusChipProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof statusChipVariants> {
  status: "online" | "offline" | "processing" | "submitted"
  size?: "sm" | "md" | "lg"
  icon?: React.ReactNode
  children?: React.ReactNode
}

const StatusChip = React.forwardRef<HTMLSpanElement, StatusChipProps>(
  ({ className, status, size, icon, children, ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={cn(statusChipVariants({ status, size }), className)}
        {...props}
      >
        {icon && (
          <span className="flex-shrink-0" aria-hidden="true">
            {icon}
          </span>
        )}
        {children}
      </span>
    )
  }
)
StatusChip.displayName = "StatusChip"

export { StatusChip, statusChipVariants }