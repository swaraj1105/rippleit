"use client"

import { useId, useRef, useState, type DragEvent } from "react"
import QRCode from "react-qr-code"
import { Check, Download, Link2, Loader2, Upload, X } from "lucide-react"
import { FileName } from "@/components/FileName"
import { Ripples } from "@/components/Ripples"
import { formatBytes, formatClock } from "@/lib/stashFormat"

export type RoomFileView = { id: string; name: string; size: number; mine: boolean }
export type UploadView = { id: string; name: string; progress: number; error?: string }

type RoomViewProps = {
  remainingMs: number
  /** Full link including the key, for sharing. */
  link: string
  /** Shown to the person who opened the room only, e.g. ABCD-2345. */
  code?: string
  files: RoomFileView[]
  uploads: UploadView[]
  isOwner: boolean
  busyFileId: string | null
  copied: boolean
  onAddFiles: (files: File[]) => void
  onDownload: (id: string) => void
  onDownloadAll: () => void
  onShare: () => void
  onEnd: () => void
  onDismissUpload: (id: string) => void
}

const pill =
  "inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-pill px-5 font-body text-base font-bold text-ripple-ink transition-colors disabled:cursor-not-allowed disabled:opacity-50"

/** The room itself: countdown, how to invite people, the shared files, and adding more. Presentation only. */
export function RoomView(p: RoomViewProps) {
  const [showQr, setShowQr] = useState(false)
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const qrId = useId()
  const urgent = p.remainingMs < 60_000

  const drop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const dropped = Array.from(e.dataTransfer.files)
    if (dropped.length) p.onAddFiles(dropped)
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      {/* Countdown */}
      <section aria-label="Time left" className="flex flex-col items-center gap-4 rounded-panel bg-ripple-mint-soft px-6 py-8 text-center">
        <div className="w-44 [container-type:inline-size]">
          <Ripples state="waiting">
            <span role="timer" aria-label={`${formatClock(p.remainingMs)} left`} className="font-display text-[19cqw] font-extrabold leading-none">
              {formatClock(p.remainingMs)}
            </span>
          </Ripples>
        </div>
        <p className="text-base font-bold" role="status">
          {urgent ? "Less than a minute left. Download what you need." : "Everything in this room is deleted when the timer ends."}
        </p>
      </section>

      {/* Invite */}
      <section aria-labelledby="invite-heading" className="rounded-panel border-2 border-ripple-teal p-5">
        <h2 id="invite-heading" className="font-display text-xl font-extrabold">Invite people</h2>
        <p className="mt-1 text-base">Anyone with the link{p.code ? " or code" : ""} can join, add files and download.</p>
        {p.code && (
          <p className="mt-4 text-sm font-bold">
            Code <span className="ml-2 rounded-field bg-ripple-mint-soft px-3 py-2 font-display text-xl font-extrabold tracking-widest">{p.code}</span>
          </p>
        )}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button type="button" onClick={p.onShare} className={`${pill} bg-ripple-coral hover:brightness-95`}>
            {p.copied ? <><Check className="h-5 w-5" aria-hidden="true" /> Copied</> : <><Link2 className="h-5 w-5" aria-hidden="true" /> Share link</>}
          </button>
          <button
            type="button"
            onClick={() => setShowQr((v) => !v)}
            aria-expanded={showQr}
            aria-controls={qrId}
            className={`${pill} border-2 border-ripple-teal hover:bg-ripple-mint-deep/60`}
          >
            {showQr ? "Hide QR" : "Show QR"}
          </button>
        </div>
        <div id={qrId} hidden={!showQr} className="mx-auto mt-4 w-fit rounded-panel bg-white p-4">
          {showQr && <QRCode value={p.link} size={168} aria-label="QR code for the room link" />}
        </div>
      </section>

      {/* Files */}
      <section aria-labelledby="files-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 id="files-heading" className="font-display text-xl font-extrabold">Files <span className="text-base font-bold">({p.files.length})</span></h2>
          {p.files.length > 1 && (
            <button type="button" onClick={p.onDownloadAll} disabled={p.busyFileId !== null} className="inline-flex items-center gap-2 rounded-pill px-3 py-2 text-sm font-bold underline-offset-4 hover:underline disabled:opacity-50">
              <Download className="h-4 w-4" aria-hidden="true" /> Download all
            </button>
          )}
        </div>

        <label
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-panel border-2 border-dashed border-ripple-teal px-5 py-7 text-center transition-colors hover:bg-ripple-mint-deep/60 ${dragging ? "bg-ripple-mint-deep/60" : "bg-ripple-mint-soft"}`}
        >
          <Upload className="h-6 w-6" aria-hidden="true" />
          <span className="text-base font-bold">Add files</span>
          <span className="text-sm">Tap to choose, or drop them here. Up to 100 MB each for now.</span>
          <input
            ref={input}
            type="file"
            multiple
            className="sr-only"
            onChange={(e) => {
              const chosen = Array.from(e.target.files ?? [])
              e.target.value = ""
              if (chosen.length) p.onAddFiles(chosen)
            }}
          />
        </label>

        {p.uploads.length > 0 && (
          <ul className="space-y-2" aria-label="Uploads in progress">
            {p.uploads.map((u) => (
              <li key={u.id} className="rounded-field border-2 border-ripple-teal px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <FileName name={u.name} className="text-base font-bold" />
                  {u.error ? (
                    <button type="button" onClick={() => p.onDismissUpload(u.id)} aria-label={`Dismiss ${u.name}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-pill hover:bg-ripple-mint-deep/60">
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <span className="shrink-0 text-sm font-bold">{Math.round(u.progress * 100)}%</span>
                  )}
                </div>
                {u.error ? (
                  <p role="alert" className="mt-1 text-sm font-semibold">{u.error}</p>
                ) : (
                  <div className="mt-2 h-2 overflow-hidden rounded-pill bg-ripple-mint-deep" aria-hidden="true">
                    <div className="h-full rounded-pill bg-ripple-teal transition-[width]" style={{ width: `${Math.max(4, u.progress * 100)}%` }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {p.files.length === 0 && p.uploads.length === 0 ? (
          <p className="py-4 text-center text-base">No files yet. Add the first one.</p>
        ) : (
          <ul className="space-y-2" aria-label="Files in this room">
            {p.files.map((f) => (
              <li key={f.id} className="flex items-center gap-3 rounded-field bg-ripple-mint-soft px-4 py-3">
                <div className="min-w-0 flex-1">
                  <FileName name={f.name} className="text-base font-bold" />
                  <p className="text-sm">{formatBytes(f.size)}{f.mine ? " · added by you" : ""}</p>
                </div>
                <button
                  type="button"
                  onClick={() => p.onDownload(f.id)}
                  disabled={p.busyFileId !== null}
                  aria-label={`Download ${f.name}`}
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-pill bg-ripple-teal px-4 text-sm font-bold text-white hover:brightness-110 disabled:opacity-50"
                >
                  {p.busyFileId === f.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
                  <span>{p.busyFileId === f.id ? "Opening" : "Download"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {p.isOwner && (
        <button type="button" onClick={p.onEnd} className={`${pill} w-full border-2 border-ripple-ink/40 hover:bg-ripple-mint-deep/60`}>
          End room now and delete everything
        </button>
      )}
    </div>
  )
}
