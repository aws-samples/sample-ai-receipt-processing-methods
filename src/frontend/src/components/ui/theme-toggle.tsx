import * as React from "react"
import { Moon, Sun, Monitor } from "lucide-react"
import { cn } from "../../lib/utils"
import { useTheme } from "../../contexts/ThemeContext"
import { respectsReducedMotion, microAnimations, themeTransitions } from "../../lib/animations"

interface ThemeToggleProps {
  className?: string
  size?: "sm" | "md" | "lg"
  variant?: "button" | "dropdown"
}

const ThemeToggle: React.FC<ThemeToggleProps> = ({ 
  className,
  size = "md",
  variant = "button"
}) => {
  const { theme, themeMode, setThemeMode, toggleTheme, isTransitioning } = useTheme()
  const [isOpen, setIsOpen] = React.useState(false)

  const sizeClasses = {
    sm: "h-8 w-8",
    md: "h-10 w-10", 
    lg: "h-12 w-12"
  }

  const iconSizes = {
    sm: 16,
    md: 18,
    lg: 20
  }

  const getThemeIcon = () => {
    switch (themeMode) {
      case 'dark':
        return <Moon size={iconSizes[size]} />
      case 'light':
        return <Sun size={iconSizes[size]} />
      case 'system':
        return <Monitor size={iconSizes[size]} />
      default:
        return theme === 'dark' ? <Moon size={iconSizes[size]} /> : <Sun size={iconSizes[size]} />
    }
  }

  if (variant === "dropdown") {
    return (
      <div className="relative">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className={cn(
            "inline-flex items-center justify-center rounded-md border border-input bg-background",
            "hover:bg-accent hover:text-accent-foreground",
            "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
            "transition-all duration-200 ease-out",
            respectsReducedMotion("hover:scale-105 active:scale-95"),
            sizeClasses[size],
            isTransitioning && themeTransitions.smooth,
            className
          )}
          aria-label="Toggle theme"
        >
          <div className={cn(
            "transition-transform duration-200",
            respectsReducedMotion("hover:rotate-12"),
            isTransitioning && "animate-spin"
          )}>
            {getThemeIcon()}
          </div>
        </button>

        {isOpen && (
          <div className={cn(
            "absolute right-0 mt-2 w-48 rounded-md border bg-popover p-1 shadow-md",
            "z-50",
            respectsReducedMotion("animate-scale-in")
          )}>
            <button
              onClick={() => {
                setThemeMode('light')
                setIsOpen(false)
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                "hover:bg-accent hover:text-accent-foreground",
                "transition-colors duration-150",
                themeMode === 'light' && "bg-accent text-accent-foreground"
              )}
            >
              <Sun size={16} />
              Light
            </button>
            <button
              onClick={() => {
                setThemeMode('dark')
                setIsOpen(false)
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                "hover:bg-accent hover:text-accent-foreground",
                "transition-colors duration-150",
                themeMode === 'dark' && "bg-accent text-accent-foreground"
              )}
            >
              <Moon size={16} />
              Dark
            </button>
            <button
              onClick={() => {
                setThemeMode('system')
                setIsOpen(false)
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                "hover:bg-accent hover:text-accent-foreground",
                "transition-colors duration-150",
                themeMode === 'system' && "bg-accent text-accent-foreground"
              )}
            >
              <Monitor size={16} />
              System
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <button
      onClick={toggleTheme}
      className={cn(
        "inline-flex items-center justify-center rounded-md border border-input bg-background",
        "hover:bg-accent hover:text-accent-foreground",
        "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
        "transition-all duration-200 ease-out",
        respectsReducedMotion("hover:scale-105 active:scale-95"),
        sizeClasses[size],
        isTransitioning && themeTransitions.smooth,
        className
      )}
      aria-label="Toggle theme"
      disabled={isTransitioning}
    >
      <div className={cn(
        "transition-all duration-300 ease-in-out",
        respectsReducedMotion("hover:rotate-12"),
        isTransitioning && "animate-spin"
      )}>
        {getThemeIcon()}
      </div>
    </button>
  )
}

export { ThemeToggle }