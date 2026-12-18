import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

export type RipplesState = "idle" | "waiting" | "connected" | "closed"

type RipplesProps = {
  /** idle: static. waiting: waves + orbiting dot. connected: settled. closed: stopped, faded. */
  state?: RipplesState
  /** Shown in the solid teal core, e.g. the six-digit code. */
  children?: ReactNode
  /** Hide the small coral dot (e.g. for tiny logo-sized uses). */
  showDot?: boolean
  className?: string
}

/**
 * Concentric ripples around a solid teal core. Purely decorative: the rings are
 * aria-hidden and motion is never the only status signal, so screens must show
 * the status as text too. Motion is CSS-only and switches off under
 * prefers-reduced-motion (rings stay as static shapes). See globals.css.
 *
 * Size it from outside (it fills its container, square). The outer rings
 * deliberately overflow the box; clip with overflow-hidden on a parent if needed.
 */
export function Ripples({ state = "idle", children, showDot = true, className }: RipplesProps) {
  return (
    <div className={cn("ripples relative aspect-square w-full text-ripple-teal", className)} data-state={state}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true" focusable="false">
        <g className="ripples__rings" fill="none" stroke="currentColor">
          <circle cx="50" cy="50" r="57" strokeWidth="0.35" opacity="0.2" />
          <circle cx="50" cy="50" r="49" strokeWidth="0.45" opacity="0.35" />
          <circle cx="50" cy="50" r="41" strokeWidth="0.6" opacity="0.5" />
          <circle cx="50" cy="50" r="33" strokeWidth="0.5" strokeDasharray="1.6 2.2" strokeLinecap="round" opacity="0.7" />
        </g>
        <g aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="0.5">
          <circle className="ripples__wave" cx="50" cy="50" r="46" />
          <circle className="ripples__wave" cx="50" cy="50" r="46" />
          <circle className="ripples__wave" cx="50" cy="50" r="46" />
        </g>
        {showDot && (
          <g className="ripples__orbit">
            <circle className="ripples__dot" cx="82.3" cy="23.1" r="2.6" fill="var(--color-ripple-coral)" />
          </g>
        )}
      </svg>
      {children !== undefined && (
        <div className="absolute left-1/2 top-1/2 flex aspect-square w-[48%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ripple-teal text-center text-white">
          {children}
        </div>
      )}
    </div>
  )
}
