"use client"

import { useEffect, useRef, type ReactNode } from "react"

type RippleDialogProps = {
  /** id of the heading inside that names the dialog */
  labelledBy: string
  onClose: () => void
  children: ReactNode
  className?: string
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"])'

/** Mint panel on a solid scrim. Escape closes, Tab stays inside, focus returns to where it was. */
export function RippleDialog({ labelledBy, onClose, children, className }: RippleDialogProps) {
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    panel.current?.focus()
    return () => previous?.focus?.()
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ripple-ink/70 p-4">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation()
            onClose()
          } else if (e.key === "Tab" && panel.current) {
            const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE))
            if (items.length === 0) return
            const first = items[0]
            const last = items[items.length - 1]
            if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
              e.preventDefault()
              last.focus()
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault()
              first.focus()
            }
          }
        }}
        className={`ripple-scope max-h-[90vh] w-full overflow-y-auto rounded-panel bg-ripple-mint p-6 font-body text-ripple-ink outline-none sm:p-8 ${className ?? "max-w-md"}`}
      >
        {children}
      </div>
    </div>
  )
}
