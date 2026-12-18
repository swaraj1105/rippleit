"use client"

import { AlertTriangle } from "lucide-react"
import { RippleDialog } from "@/components/RippleDialog"

type NoticeDialogProps = {
  title: string
  message: string
  onClose: () => void
}

/** A friendly replacement for window.alert(): same Ripple dialog, Escape or OK closes it. */
export function NoticeDialog({ title, message, onClose }: NoticeDialogProps) {
  return (
    <RippleDialog labelledBy="notice-heading" onClose={onClose} className="max-w-sm">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-ripple-mint-deep">
          <AlertTriangle size={26} aria-hidden="true" />
        </div>
        <h2 id="notice-heading" className="font-display text-2xl font-extrabold">
          {title}
        </h2>
        <p className="text-base">{message}</p>
        <button
          onClick={onClose}
          className="mt-2 inline-flex h-14 w-full items-center justify-center rounded-pill bg-ripple-coral font-bold text-ripple-ink hover:brightness-95"
        >
          OK
        </button>
      </div>
    </RippleDialog>
  )
}
