import type { ReactNode } from "react"

type ProgressRingProps = {
  /** 0 to 100 */
  value: number
  /** Centre content, usually the percentage. */
  children?: ReactNode
  className?: string
}

/**
 * Coral progress arc on a pale track, with content in the middle. Decorative: the
 * screen must also expose the value as text / a progressbar (the ring is aria-hidden).
 */
export function ProgressRing({ value, children, className }: ProgressRingProps) {
  const r = 42
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(100, value))
  return (
    <div className={`relative aspect-square w-full ${className ?? ""}`}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true" focusable="false">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-ripple-mint-deep)" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="var(--color-ripple-coral)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          className="transition-[stroke-dashoffset] duration-200 ease-out motion-reduce:transition-none"
        />
      </svg>
      {children !== undefined && <div className="absolute inset-0 flex items-center justify-center">{children}</div>}
    </div>
  )
}
