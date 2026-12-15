"use client"

import { useState } from "react"
import { ArrowLeft, QrCode } from "lucide-react"
import { Ripples } from "@/components/Ripples"

type ReceiverCodeProps = {
  /** Digits typed so far (the parent owns this state). */
  code: string
  onCodeChange: (code: string) => void
  /** Join the room with the current code. */
  onSubmit: () => void
  /** Open the QR scanner. */
  onScan: () => void
  onClose: () => void
  linkWarning?: string | null
  /** Optional connection feedback, e.g. "Connecting to 482917...". Announced to screen readers. */
  status?: string
}

const CELLS = 6
const pill =
  "inline-flex h-14 w-full items-center justify-center gap-2 whitespace-nowrap rounded-pill px-4 font-body text-base font-bold text-ripple-ink transition-colors disabled:cursor-not-allowed disabled:opacity-50"

/**
 * Receiver "Got a code?" screen. One real <input> sits invisibly over six round cells,
 * so typing, paste, backspace, mobile keyboards and password managers all behave like a
 * normal field; the cells only mirror its value. Presentation only: behaviour is passed in.
 */
export function ReceiverCode({ code, onCodeChange, onSubmit, onScan, onClose, linkWarning, status }: ReceiverCodeProps) {
  const [focused, setFocused] = useState(false)
  const complete = code.length === CELLS
  const active = Math.min(code.length, CELLS - 1)

  return (
    <section
      aria-labelledby="receiver-heading"
      className="ripple-scope relative mx-auto flex min-h-[640px] w-full max-w-md flex-col overflow-hidden rounded-panel bg-ripple-mint px-6 pb-8 pt-6 font-body text-ripple-ink"
    >
      {/* Cropped ripple decoration, top right */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 w-48 sm:-right-16 sm:-top-20 sm:w-64">
        <Ripples state="idle" showDot={false}>
          <span />
        </Ripples>
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close connection"
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill py-2.5 text-sm font-bold underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" /> <span>Close<span className="hidden min-[360px]:inline"> connection</span></span>
        </button>
      </div>

      <form
        className="relative mt-16"
        onSubmit={(e) => {
          e.preventDefault()
          if (complete) onSubmit()
        }}
      >
        <h2 id="receiver-heading" className="font-display text-[1.65rem] font-extrabold leading-tight sm:text-3xl">
          Got a code?
        </h2>
        <p className="mt-3 text-lg">Type the six digits you were given.</p>

        {linkWarning && (
          <p role="alert" className="mt-4 rounded-field border border-ripple-ink/30 bg-ripple-mint-soft px-4 py-3 text-sm font-semibold">
            {linkWarning}
          </p>
        )}

        <div className="relative mt-8 [container-type:inline-size]">
          <div aria-hidden="true" className="grid grid-cols-6 gap-[2.5cqw]">
            {Array.from({ length: CELLS }, (_, i) => (
              <div
                key={i}
                className={`flex aspect-square items-center justify-center rounded-cell border-2 border-ripple-teal bg-ripple-mint-soft font-display text-[6.5cqw] font-extrabold ${
                  focused && i === active ? "outline outline-[3px] outline-offset-2 outline-ripple-ink" : ""
                }`}
              >
                {code[i] ?? ""}
              </div>
            ))}
          </div>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            autoCorrect="off"
            enterKeyHint="go"
            aria-label="Six-digit code"
            value={code}
            onChange={(e) => onCodeChange(e.target.value.replace(/\D/g, "").slice(0, CELLS))}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent opacity-0"
          />
        </div>

        <div className="mt-8 space-y-3">
          <button type="submit" disabled={!complete} className={`${pill} bg-ripple-coral hover:brightness-95`}>
            Pick up files
          </button>
          <button type="button" onClick={onScan} className={`${pill} border-2 border-ripple-teal hover:bg-ripple-mint-deep/60`}>
            <QrCode className="h-5 w-5" aria-hidden="true" /> Scan their QR code
          </button>
        </div>

        <p role="status" className="mt-4 min-h-6 text-sm font-bold">
          {status}
        </p>
      </form>

      <p className="relative mt-auto pt-10 text-base">Files go straight to this device. GhostDrop never sees them.</p>
    </section>
  )
}
