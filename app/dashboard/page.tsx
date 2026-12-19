"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowUpRight, Info, X } from "lucide-react"
import { RippleDialog } from "@/components/RippleDialog"
import { RippleMark } from "@/components/RippleMark"

// Where to go when you want a direct device-to-device transfer instead (GhostDrop, WebRTC, nothing stored).
const GHOSTDROP_URL = "https://ghost-drops.vercel.app/"

const pill =
  "inline-flex h-14 items-center justify-center gap-2 whitespace-nowrap rounded-pill px-6 font-body text-base font-bold text-ripple-ink transition-colors"

export default function DashboardPage() {
  const [showAbout, setShowAbout] = useState(false)

  return (
    <div className="ripple-scope relative min-h-screen overflow-x-clip bg-ripple-mint font-body text-ripple-ink">
      {showAbout && (
        <RippleDialog labelledBy="about-heading" onClose={() => setShowAbout(false)} className="max-w-lg">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 id="about-heading" className="font-display text-2xl font-extrabold">About RippleIt</h2>
            <button onClick={() => setShowAbout(false)} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-pill hover:bg-ripple-mint-deep/60">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <p className="text-base leading-relaxed">
            RippleIt shares files with a whole room at once. Anyone in the room can add files, everyone can download them, and
            everything is deleted after a short timer.
          </p>
          <button onClick={() => setShowAbout(false)} className="mt-8 inline-flex h-14 w-full items-center justify-center rounded-pill bg-ripple-coral font-bold text-ripple-ink hover:brightness-95">
            Got it
          </button>
        </RippleDialog>
      )}

      <div className="relative z-10 mx-auto max-w-5xl space-y-8 p-5 md:p-12">
        <nav className="flex items-center justify-between gap-3">
          <Link href="/" aria-label="RippleIt home" className="flex min-w-0 items-center gap-3 rounded-pill">
            <RippleMark className="h-10 w-10 shrink-0 md:h-12 md:w-12" />
            <div className="min-w-0">
              <h1 className="font-display text-lg font-extrabold leading-tight min-[400px]:text-xl">RippleIt</h1>
              <p className="text-sm">Dashboard</p>
            </div>
          </Link>
          <button
            onClick={() => setShowAbout(true)}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-pill border-2 border-ripple-teal px-4 text-sm font-bold hover:bg-ripple-mint-deep/60"
          >
            <Info className="h-4 w-4" aria-hidden="true" /> About
          </button>
        </nav>

        <main className="mx-auto max-w-3xl space-y-5">
          <div className="rounded-panel border-2 border-dashed border-ripple-teal bg-ripple-mint-soft p-7 text-center">
            <span className="block font-display text-2xl font-extrabold">Rooms are on their way</span>
            <span className="mt-2 block text-base">Open a room, share the link, and everyone in it can add and download files.</span>
          </div>

          <a
            href={GHOSTDROP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`${pill} w-full border-2 border-ripple-teal hover:bg-ripple-mint-deep/60`}
          >
            Direct transfer? Use GhostDrop <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
          </a>
        </main>
      </div>
    </div>
  )
}
