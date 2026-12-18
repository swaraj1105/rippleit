"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowLeft, Check } from "lucide-react"
import { Ripples } from "@/components/Ripples"
import { ProgressRing } from "@/components/ProgressRing"
import { FileName } from "@/components/FileName"
import { MB, formatLeft, formatSpeed, useSpeed } from "@/components/transferFormat"

type Progress = {
  name: string
  done: number
  total: number
  mode?: "disk" | "memory"
  error?: string
}

type ReceivedFile = { name: string; data: string }

type ReceiverProgressProps = {
  /** The file arriving right now, or null between files. */
  progress: Progress | null
  /** Files that have fully arrived. */
  files: ReceivedFile[]
  onSave: (file: ReceivedFile) => void
  onClose: () => void
  linkWarning?: string | null
}

/** More than this many files and the list moves into a scroll box. */
const LIST_BOX_FROM = 2

const savePill =
  "inline-flex h-10 shrink-0 items-center justify-center rounded-pill border-2 border-ripple-teal px-5 text-sm font-bold text-ripple-ink transition-colors hover:bg-ripple-mint-deep/60"

/** Pause between files when saving them all, so the browser treats them as separate downloads. */
const SAVE_ALL_GAP_MS = 400

/** Receiver screen once connected: progress ring for the incoming file, and the files already picked up. */
export function ReceiverProgress({ progress, files, onSave, onClose, linkWarning }: ReceiverProgressProps) {
  const speed = useSpeed(progress?.name, progress?.done)
  const boxed = files.length > LIST_BOX_FROM
  const [savingAt, setSavingAt] = useState<number | null>(null) // 1-based index of the file being saved, or null
  const savingRef = useRef(false)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  /** Save every file picked up so far, oldest first, one after the other. */
  async function saveAll() {
    if (savingRef.current) return
    savingRef.current = true
    const list = [...files]
    try {
      for (let i = 0; i < list.length; i++) {
        if (!mountedRef.current) break
        setSavingAt(i + 1)
        onSave(list[i])
        if (i < list.length - 1) await new Promise((resolve) => setTimeout(resolve, SAVE_ALL_GAP_MS))
      }
    } finally {
      savingRef.current = false
      if (mountedRef.current) setSavingAt(null)
    }
  }
  const active = progress !== null && !progress.error
  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0
  const left = progress && speed && speed > 0 ? (progress.total - progress.done) / speed : null

  const heading = active ? "Picking up" : progress?.error ? "That file didn't arrive" : files.length > 0 ? "Picked up" : "Ready for files"

  return (
    <section
      aria-labelledby="progress-heading"
      className="ripple-scope relative mx-auto flex min-h-[640px] w-full max-w-md flex-col overflow-hidden rounded-panel bg-ripple-mint px-6 pb-8 pt-6 font-body text-ripple-ink"
    >
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close connection"
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill py-2.5 text-sm font-bold underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" /> <span>Close<span className="hidden min-[360px]:inline"> connection</span></span>
        </button>
        <span role="status" className="rounded-pill bg-ripple-teal px-4 py-1.5 text-sm font-bold text-white">
          Connected
        </span>
      </div>

      <h2 id="progress-heading" className="mt-8 font-display text-[1.65rem] font-extrabold leading-tight sm:text-3xl">
        {heading}
      </h2>

      {linkWarning && (
        <p role="alert" className="mt-4 rounded-field border border-ripple-ink/30 bg-ripple-mint-soft px-4 py-3 text-sm font-semibold">
          {linkWarning}
        </p>
      )}

      <div className="mx-auto mt-6 w-[58%] [container-type:inline-size]">
        {active ? (
          <ProgressRing value={pct}>
            <span aria-hidden="true" className="font-display text-[19cqw] font-extrabold">
              {pct}%
            </span>
          </ProgressRing>
        ) : (
          progress?.error ? (
          <Ripples state="closed" showDot={false} className="scale-[0.8]">
            <span />
          </Ripples>
        ) : (
          <Ripples state="connected" showDot={false} className="scale-[0.8]">
            <Check className="h-1/2 w-1/2" strokeWidth={3} aria-hidden="true" />
          </Ripples>
        )
        )}
      </div>

      {progress?.error && (
        <p role="alert" className="mt-6 rounded-field border border-ripple-ink/30 bg-ripple-mint-soft px-4 py-3 text-sm font-semibold">
          {progress.name}: {progress.error}
        </p>
      )}

      {active && progress && (
        <div className="mt-6">
          <div className="flex items-baseline justify-between gap-3">
            <FileName name={progress.name} className="font-bold" />
            <p className="shrink-0 font-bold">{pct}%</p>
          </div>
          <div
            role="progressbar"
            aria-label={`Receiving ${progress.name}`}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2 h-3 w-full overflow-hidden rounded-pill bg-ripple-mint-deep"
          >
            <div className="h-full rounded-pill bg-ripple-teal transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-sm">{speed && left !== null ? `${formatSpeed(speed)}, ${formatLeft(left)}` : "Starting…"}</p>
          {progress.mode === "memory" && progress.total > 500 * MB && (
            <p className="mt-2 text-sm">
              This browser keeps incoming files in memory, so a file this large may fail. A recent Chrome or Edge handles big files best.
            </p>
          )}
        </div>
      )}

      {files.length > 0 && (
        <div className="mt-6">
          {files.length > 1 && (
            <div className="mb-2 flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold">Picked up ({files.length})</h3>
              <button
                type="button"
                onClick={saveAll}
                disabled={savingAt !== null}
                aria-label={savingAt !== null ? `Saving file ${savingAt} of ${files.length}` : `Save all ${files.length} files`}
                className={`${savePill} h-9 px-4 disabled:cursor-wait disabled:opacity-70 disabled:hover:bg-transparent`}
              >
                {savingAt !== null ? `Saving ${savingAt} of ${files.length}…` : "Save all"}
              </button>
            </div>
          )}
          {/* Newest first. From 3 files on, the list lives in its own scroll box (about 4 rows tall, shorter on short screens). */}
          <div
            {...(boxed
              ? { tabIndex: 0, role: "region", "aria-label": `Picked up files, ${files.length} in total, newest first` }
              : {})}
            className={
              boxed
                ? "max-h-[min(17rem,38vh)] overflow-y-auto overscroll-contain rounded-field border-2 border-ripple-mint-deep p-3 [scrollbar-color:var(--color-ripple-teal)_transparent] [scrollbar-width:thin]"
                : ""
            }
          >
          <ul className="space-y-3">
            {files
              .map((file, i) => ({ file, i }))
              .reverse()
              .map(({ file, i }) => (
                <li key={`${file.name}-${i}`} className="flex items-center justify-between gap-3">
                  <p className="min-w-0 flex-1">
                    <FileName name={file.name} className="font-semibold" />
                    <span className="block text-sm font-bold">Picked up</span>
                  </p>
                  <button type="button" onClick={() => onSave(file)} aria-label={`Save ${file.name}`} className={savePill}>
                    Save
                  </button>
                </li>
              ))}
          </ul>
          </div>
        </div>
      )}

      <p className="mt-auto pt-10 text-base">Keep this page open until every file arrives.</p>
    </section>
  )
}
