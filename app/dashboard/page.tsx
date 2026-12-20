"use client"

import { useState } from "react"
import { Info, X } from "lucide-react"
import { AppShell } from "@/components/AppShell"
import { RippleDialog } from "@/components/RippleDialog"
import { StashHome } from "@/components/StashHome"

export default function DashboardPage() {
  const [showAbout, setShowAbout] = useState(false)

  return (
    <AppShell
      right={
        <button
          onClick={() => setShowAbout(true)}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-pill border-2 border-ripple-teal px-4 text-sm font-bold hover:bg-ripple-mint-deep/60"
        >
          <Info className="h-4 w-4" aria-hidden="true" /> About
        </button>
      }
    >
      {showAbout && (
        <RippleDialog labelledBy="about-heading" onClose={() => setShowAbout(false)} className="max-w-lg">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 id="about-heading" className="font-display text-2xl font-extrabold">About RippleIt</h2>
            <button onClick={() => setShowAbout(false)} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-pill hover:bg-ripple-mint-deep/60">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <p className="text-base leading-relaxed">
            RippleIt shares files with a whole room at once. Anyone in the room can add files and everyone can download them.
            Files are encrypted in your browser before they leave your device. The room stays open for a day, or until its owner ends it, and each file is deleted after the time its adder picks (5, 10 or 15 minutes).
          </p>
          <button onClick={() => setShowAbout(false)} className="mt-8 inline-flex h-14 w-full items-center justify-center rounded-pill bg-ripple-coral font-bold text-ripple-ink hover:brightness-95">
            Got it
          </button>
        </RippleDialog>
      )}
      <StashHome />
    </AppShell>
  )
}
