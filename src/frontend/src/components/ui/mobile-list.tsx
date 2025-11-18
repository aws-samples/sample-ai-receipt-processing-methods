import * as React from "react"
import { useState, useRef } from "react"
import { cn } from "../../lib/utils"
import { useSwipeGestures, usePullToRefresh } from "../../hooks/useMobileInteractions"

interface MobileListItemProps {
  children: React.ReactNode
  onSwipeLeft?: () => void
  onSwipeRight?: () => void
  swipeLeftContent?: React.ReactNode
  swipeRightContent?: React.ReactNode
  className?: string
}

const MobileListItem: React.FC<MobileListItemProps> = ({
  children,
  onSwipeLeft,
  onSwipeRight,
  swipeLeftContent,
  swipeRightContent,
  className,
}) => {
  const [swipeOffset, setSwipeOffset] = useState(0)
  const [isSwiping, setIsSwiping] = useState(false)
  const itemRef = useRef<HTMLDivElement>(null)

  const swipeRef = useSwipeGestures({
    onSwipeLeft: () => {
      if (onSwipeLeft) {
        setSwipeOffset(-100)
        setTimeout(() => {
          onSwipeLeft()
          setSwipeOffset(0)
        }, 300)
      }
    },
    onSwipeRight: () => {
      if (onSwipeRight) {
        setSwipeOffset(100)
        setTimeout(() => {
          onSwipeRight()
          setSwipeOffset(0)
        }, 300)
      }
    },
  })

  React.useImperativeHandle(swipeRef, () => itemRef.current!)

  return (
    <div className="relative overflow-hidden">
      {/* Left swipe action */}
      {swipeLeftContent && (
        <div className="absolute inset-y-0 right-0 flex items-center justify-center bg-destructive text-destructive-foreground px-4 z-10">
          {swipeLeftContent}
        </div>
      )}
      
      {/* Right swipe action */}
      {swipeRightContent && (
        <div className="absolute inset-y-0 left-0 flex items-center justify-center bg-primary text-primary-foreground px-4 z-10">
          {swipeRightContent}
        </div>
      )}
      
      {/* Main content */}
      <div
        ref={itemRef}
        className={cn(
          "relative bg-background transition-transform duration-300 ease-out",
          isSwiping && "transition-none",
          className
        )}
        style={{
          transform: `translateX(${swipeOffset}px)`,
        }}
      >
        {children}
      </div>
    </div>
  )
}

interface MobileListProps {
  children: React.ReactNode
  onRefresh?: () => void
  refreshing?: boolean
  className?: string
  emptyState?: React.ReactNode
  loadMore?: () => void
  hasMore?: boolean
  loading?: boolean
}

const MobileList: React.FC<MobileListProps> = ({
  children,
  onRefresh,
  refreshing = false,
  className,
  emptyState,
  loadMore,
  hasMore = false,
  loading = false,
}) => {
  const { ref: pullRef, isPulling, pullDistance } = usePullToRefresh(
    onRefresh || (() => {}),
    100
  )

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!loadMore || !hasMore || loading) return

    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget
    if (scrollTop + clientHeight >= scrollHeight - 100) {
      loadMore()
    }
  }

  return (
    <div className="relative">
      {/* Pull to refresh indicator */}
      {onRefresh && (
        <div
          className={cn(
            "absolute top-0 left-0 right-0 flex items-center justify-center py-4 bg-background/90 backdrop-blur-sm z-20 transition-transform duration-300",
            isPulling ? "translate-y-0" : "-translate-y-full"
          )}
        >
          <div className="flex items-center space-x-2 text-sm text-muted-foreground">
            <div className={cn(
              "w-4 h-4 border-2 border-current border-t-transparent rounded-full",
              (refreshing || isPulling) && "animate-spin"
            )} />
            <span>
              {refreshing ? "Refreshing..." : isPulling ? "Release to refresh" : "Pull to refresh"}
            </span>
          </div>
        </div>
      )}

      {/* List container */}
      <div
        ref={pullRef as React.RefObject<HTMLDivElement>}
        className={cn(
          "mobile-scroll-container",
          onRefresh && "pull-to-refresh",
          className
        )}
        onScroll={handleScroll}
        style={{
          transform: onRefresh ? `translateY(${Math.min(pullDistance * 0.5, 50)}px)` : undefined,
        }}
      >
        {React.Children.count(children) === 0 && emptyState ? (
          <div className="py-12">
            {emptyState}
          </div>
        ) : (
          <div className="space-y-1">
            {children}
          </div>
        )}

        {/* Load more indicator */}
        {hasMore && (
          <div className="flex items-center justify-center py-6">
            {loading ? (
              <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                <span>Loading more...</span>
              </div>
            ) : (
              <button
                onClick={loadMore}
                className="text-sm text-primary hover:text-primary/80 font-medium"
              >
                Load more
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export { MobileList, MobileListItem }