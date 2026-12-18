"use client"

import type { ChangeEvent } from "react"
import { ArrowLeft, Loader2, Upload, X } from "lucide-react"
import { Ripples } from "@/components/Ripples"
import { ProgressRing } from "@/components/ProgressRing"
import { FileName } from "@/components/FileName"
import { formatBytes, formatLeft, formatSpeed, useSpeed } from "@/components/transferFormat"

type SenderQueueProps = {
  files: File[]
  onAddFiles: (e: ChangeEvent<HTMLInputElement>) => void
  onRemove: (index: number) => void
  onSend: () => void
  isSending: boolean
  /** The file going out right now (index and count are 1-based, across the batch). */
  progress: { name: string; done: number; total: number; index: number; count: number } | null
  onClose: () => void
  linkWarning?: string | null
}

/** More than this many queued files and the list moves into a scroll box. */
const LIST_BOX_FROM = 2

/** Sender screen once the other device has connected: pick files, review the queue, send. Presentation only. */
export function SenderQueue({ files, onAddFiles, onRemove, onSend, isSending, progress, onClose, linkWarning }: SenderQueueProps) {
  const speed = useSpeed(progress?.name, progress?.done)
  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0
  const left = progress && speed && speed > 0 ? (progress.total - progress.done) / speed : null
  const boxed = files.length > LIST_BOX_FROM
  const canSend = files.length > 0 && !isSending

  return (
    <section
      aria-labelledby="queue-heading"
      className="ripple-scope relative mx-auto flex min-h-[640px] w-full max-w-md flex-col overflow-hidden rounded-panel bg-ripple-mint px-6 pb-8 pt-6 font-body text-ripple-ink"
    >
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close connection"
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill py-2.5 text-sm font-bold underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Close<span className="hidden min-[360px]:inline"> connection</span>
          </span>
        </button>
        <span role="status" className="rounded-pill bg-ripple-teal px-4 py-1.5 text-sm font-bold text-white">
          Connected
        </span>
      </div>

      <h2 id="queue-heading" className="mt-8 font-display text-[1.65rem] font-extrabold leading-tight sm:text-3xl">
        {isSending ? "Sending" : "Pick files to send"}
      </h2>

      {linkWarning && (
        <p role="alert" className="mt-4 rounded-field border border-ripple-ink/30 bg-ripple-mint-soft px-4 py-3 text-sm font-semibold">
          {linkWarning}
        </p>
      )}

      {isSending && progress && (
        <div className="mt-6">
          <div className="mx-auto w-[46%] [container-type:inline-size]">
            <ProgressRing value={pct}>
              <span aria-hidden="true" className="font-display text-[19cqw] font-extrabold">
                {pct}%
              </span>
            </ProgressRing>
          </div>
          <p className="mt-4 text-sm font-bold">
            File {progress.index} of {progress.count}
          </p>
          <div className="mt-1 flex items-baseline justify-between gap-3">
            <FileName name={progress.name} className="font-bold" />
            <span className="shrink-0 font-bold">{pct}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={`Sending ${progress.name}`}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2 h-3 w-full overflow-hidden rounded-pill bg-ripple-mint-deep"
          >
            <div className="h-full rounded-pill bg-ripple-teal transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-sm">
            {speed && left !== null ? `${formatSpeed(speed)}, ${formatLeft(left)}` : "Starting…"} · {formatBytes(progress.done)} of {formatBytes(progress.total)}
          </p>
        </div>
      )}

      {/* Drop zone: a label around a real file input, so click, tap, drag and keyboard all work. */}
      <label className="relative mt-6 block cursor-pointer rounded-field focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-ripple-ink">
        <span className="sr-only">Choose files to send</span>
        <input type="file" multiple onChange={onAddFiles} className="sr-only" />
        <div className="relative flex h-40 items-center justify-center overflow-hidden rounded-field border-2 border-dashed border-ripple-teal bg-ripple-mint-soft transition-colors hover:bg-ripple-mint-deep/60">
          <div aria-hidden="true" className="absolute left-1/2 top-1/2 w-40 -translate-x-1/2 -translate-y-1/2 opacity-70">
            <Ripples state="connected" showDot={false}>
              <span />
            </Ripples>
          </div>
          <span className="relative z-10 inline-flex items-center gap-2 rounded-pill bg-ripple-mint px-4 py-2 text-sm font-bold">
            <Upload className="h-4 w-4" aria-hidden="true" /> Drop files here or tap to choose
          </span>
        </div>
      </label>

      <div className="mt-6">
        <h3 className="mb-2 text-sm font-bold">{files.length === 0 ? "Queue" : `Queued (${files.length})`}</h3>
        {files.length === 0 ? (
          <p className="text-base">Nothing queued yet.</p>
        ) : (
          <div
            {...(boxed ? { tabIndex: 0, role: "region", "aria-label": `Queued files, ${files.length} in total` } : {})}
            className={
              boxed
                ? "max-h-[min(17rem,38vh)] overflow-y-auto overscroll-contain rounded-field border-2 border-ripple-mint-deep p-3 [scrollbar-color:var(--color-ripple-teal)_transparent] [scrollbar-width:thin]"
                : ""
            }
          >
            <ul className="space-y-3">
              {files.map((file, i) => (
                <li key={`${file.name}-${i}`} className="flex items-center justify-between gap-3">
                  <p className="min-w-0 flex-1">
                    <FileName name={file.name} className="font-semibold" />
                    <span className="block text-sm">{formatBytes(file.size)}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => onRemove(i)}
                    disabled={isSending}
                    aria-label={`Remove ${file.name}`}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill border-2 border-ripple-teal hover:bg-ripple-mint-deep/60 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onSend}
        disabled={!canSend}
        aria-busy={isSending}
        className="mt-6 inline-flex h-14 w-full items-center justify-center gap-2 whitespace-nowrap rounded-pill bg-ripple-coral px-4 font-body text-base font-bold text-ripple-ink transition-colors hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSending ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Sending…
          </>
        ) : files.length > 0 ? (
          `Send ${files.length} ${files.length === 1 ? "file" : "files"}`
        ) : (
          "Send files"
        )}
      </button>
      <p className="mt-auto pt-6 text-base">{isSending ? "Keep this page open until sending finishes." : "Files go straight to the other device."}</p>
    </section>
  )
}
