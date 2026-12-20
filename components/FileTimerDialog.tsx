"use client"

import { RippleDialog } from "@/components/RippleDialog"
import { FILE_MINUTES } from "@/lib/stashFormat"

const pill =
  "inline-flex h-14 items-center justify-center rounded-pill px-6 font-body text-base font-bold text-ripple-ink transition-colors"

type Props = {
  files: File[]
  minutes: number
  onMinutes: (m: number) => void
  onCancel: () => void
  onConfirm: () => void
}

/** Asked every time someone adds files: how long should they stay in the room? */
export function FileTimerDialog({ files, minutes, onMinutes, onCancel, onConfirm }: Props) {
  const one = files.length === 1
  return (
    <RippleDialog labelledBy="timer-heading" onClose={onCancel} className="max-w-sm">
      <h2 id="timer-heading" className="font-display text-2xl font-extrabold">
        How long should {one ? "this file" : "these files"} stay?
      </h2>
      <p className="mt-2 break-words text-base">
        {one ? files[0].name : `${files.length} files`} will be deleted for everyone when the time is up.
      </p>
      <div role="radiogroup" aria-label="Time before deletion" className="mt-5 grid grid-cols-3 gap-3">
        {FILE_MINUTES.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={minutes === m}
            onClick={() => onMinutes(m)}
            className={`inline-flex h-12 items-center justify-center rounded-pill px-3 text-base font-bold transition-colors ${
              minutes === m ? "bg-ripple-teal text-white" : "border-2 border-ripple-teal hover:bg-ripple-mint-deep/60"
            }`}
          >
            {m} min
          </button>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <button type="button" onClick={onCancel} className={`${pill} border-2 border-ripple-teal hover:bg-ripple-mint-deep/60`}>
          Cancel
        </button>
        <button type="button" onClick={onConfirm} className={`${pill} bg-ripple-coral hover:brightness-95`}>
          Add {one ? "file" : `${files.length} files`}
        </button>
      </div>
    </RippleDialog>
  )
}
