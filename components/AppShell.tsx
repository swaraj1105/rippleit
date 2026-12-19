import Link from "next/link"
import type { ReactNode } from "react"
import { RippleMark } from "@/components/RippleMark"

/** Page frame for the app screens: mint background and the RippleIt header. */
export function AppShell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="ripple-scope relative min-h-screen overflow-x-clip bg-ripple-mint font-body text-ripple-ink">
      <div className="relative z-10 mx-auto max-w-5xl space-y-8 p-5 md:p-12">
        <nav className="flex items-center justify-between gap-3">
          <Link href="/" aria-label="RippleIt home" className="flex min-w-0 items-center gap-3 rounded-pill">
            <RippleMark className="h-10 w-10 shrink-0 md:h-12 md:w-12" />
            <div className="min-w-0">
              <p className="font-display text-lg font-extrabold leading-tight min-[400px]:text-xl">RippleIt</p>
              <p className="text-sm">Rooms</p>
            </div>
          </Link>
          {right}
        </nav>
        <main>{children}</main>
      </div>
    </div>
  )
}
