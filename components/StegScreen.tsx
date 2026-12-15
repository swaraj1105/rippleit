"use client"

import { useEffect, useId, useState, type ChangeEvent, type ReactNode } from "react"
import { Check, Copy, RefreshCw, Sparkles, Upload } from "lucide-react"
import { Ripples } from "@/components/Ripples"
import { FileName } from "@/components/FileName"

type StegScreenProps = {
  mode: "ENCODE" | "DECODE"
  onModeChange: (mode: "ENCODE" | "DECODE") => void
  imageSource: "UPLOAD" | "GENERATE"
  onImageSourceChange: (source: "UPLOAD" | "GENERATE") => void
  selectedImage: string | null
  fileName: string
  onUpload: (e: ChangeEvent<HTMLInputElement>) => void
  message: string
  onMessageChange: (text: string) => void
  aiPrompt: string
  onAiPromptChange: (text: string) => void
  onRandomizePrompt: () => void
  onGenerate: () => void
  isGenerating: boolean
  isProcessing: boolean
  /** Reveal is scanning the image (draws the sweep inside the preview). */
  scanOverlay?: ReactNode
  onSubmit: () => void
  /** The revealed text (or the "no message found" notice). Empty until something was revealed. */
  decodedMessage: string
  /** How the revealed text is drawn (the page passes its scramble animation). */
  revealedContent?: ReactNode
  isDecodedCopied: boolean
  onCopyDecoded: () => void
}

/** How many characters fit in an image: 3 bits per pixel, 8 bits per character, minus the 5-character end marker. */
function useCapacity(src: string | null) {
  const [capacity, setCapacity] = useState<number | null>(null)
  useEffect(() => {
    if (!src) {
      setCapacity(null)
      return
    }
    let cancelled = false
    const img = new Image()
    img.onload = () => {
      if (!cancelled) setCapacity(Math.max(0, Math.floor((img.width * img.height * 3) / 8) - 5))
    }
    img.onerror = () => {
      if (!cancelled) setCapacity(null)
    }
    img.src = src
    return () => {
      cancelled = true
    }
  }, [src])
  return capacity
}

const nf = new Intl.NumberFormat("en-US")
const pill =
  "inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-pill px-5 font-body text-base font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
const field =
  "w-full rounded-field border-2 border-ripple-teal bg-ripple-mint-soft px-5 py-3 font-body text-base text-ripple-ink placeholder:text-ripple-ink/60"

/** Hide / Reveal a message in a PNG. Presentation only: all behaviour comes in as props. */
export function StegScreen(p: StegScreenProps) {
  const encode = p.mode === "ENCODE"
  const capacity = useCapacity(p.selectedImage)
  const used = p.message.length
  const tooLong = encode && capacity !== null && used > capacity
  const fill = capacity ? Math.min(100, (used / capacity) * 100) : 0
  const msgId = useId()

  return (
    <section
      aria-label="Hide or reveal a message in a picture"
      className="ripple-scope relative mx-auto flex w-full max-w-md flex-col overflow-hidden rounded-panel bg-ripple-mint px-6 pb-8 pt-6 font-body text-ripple-ink"
    >
      <div role="tablist" aria-label="Mode" className="grid grid-cols-2 gap-3">
        {(["ENCODE", "DECODE"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            type="button"
            aria-selected={p.mode === m}
            onClick={() => p.onModeChange(m)}
            className={`${pill} h-12 px-3 text-sm min-[400px]:text-base ${p.mode === m ? "bg-ripple-teal text-white" : "border-2 border-ripple-teal text-ripple-ink hover:bg-ripple-mint-deep/60"}`}
          >
            <span>
              {m === "ENCODE" ? "Hide" : "Reveal"}
              <span className="hidden min-[360px]:inline"> a message</span>
            </span>
          </button>
        ))}
      </div>

      {encode && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Where the picture comes from">
          {(["UPLOAD", "GENERATE"] as const).map((src) => (
            <button
              key={src}
              type="button"
              aria-pressed={p.imageSource === src}
              onClick={() => p.onImageSourceChange(src)}
              className={`inline-flex h-10 items-center gap-1.5 rounded-pill px-4 text-sm font-bold transition-colors ${
                p.imageSource === src ? "bg-ripple-mint-deep" : "border-2 border-ripple-mint-deep hover:bg-ripple-mint-deep/60"
              }`}
            >
              {src === "UPLOAD" ? <Upload className="h-4 w-4" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
              {src === "UPLOAD" ? "Use my picture" : "Make one with AI"}
            </button>
          ))}
        </div>
      )}

      {/* Picture well: a label around a real file input, so click, tap and keyboard all work. */}
      <label className="relative mt-4 block cursor-pointer rounded-field focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-ripple-ink">
        <span className="sr-only">{encode ? "Choose the picture to hide your message in" : "Choose the picture with a hidden message"}</span>
        <input type="file" accept="image/*" onChange={p.onUpload} className="sr-only" />
        <div className="relative flex h-44 items-center justify-center overflow-hidden rounded-field bg-ripple-mint-deep">
          {p.selectedImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.selectedImage} alt="" className="h-full w-full object-contain" />
          ) : (
            <>
              <div aria-hidden="true" className="absolute left-1/2 top-1/2 w-44 -translate-x-1/2 -translate-y-1/2">
                <Ripples state="idle">
                  <span />
                </Ripples>
              </div>
              <span className="relative z-10 mt-24 inline-flex items-center gap-2 rounded-pill bg-ripple-mint px-4 py-1.5 text-sm font-bold">
                <Upload className="h-4 w-4" aria-hidden="true" /> {encode ? "Choose a picture" : "Choose the picture"}
              </span>
            </>
          )}
          {p.scanOverlay}
        </div>
      </label>
      {p.selectedImage && p.fileName && (
        <p className="mt-2 flex text-sm">
          <FileName name={p.fileName} />
        </p>
      )}

      {encode && p.imageSource === "GENERATE" && (
        <div className="mt-4 space-y-3">
          <div className="relative">
            <input
              type="text"
              value={p.aiPrompt}
              onChange={(e) => p.onAiPromptChange(e.target.value)}
              placeholder="Describe the picture"
              aria-label="Describe the picture to make"
              className={`${field} h-12 pr-14`}
            />
            <button
              type="button"
              onClick={p.onRandomizePrompt}
              aria-label="Suggest a description"
              className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-pill hover:bg-ripple-mint-deep/60"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            onClick={p.onGenerate}
            disabled={p.isGenerating || !p.aiPrompt}
            aria-busy={p.isGenerating}
            className={`${pill} w-full border-2 border-ripple-teal hover:bg-ripple-mint-deep/60`}
          >
            {p.isGenerating ? "Making your picture…" : "Make the picture"}
          </button>
        </div>
      )}

      {encode && (
        <div className="mt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
            <span className="font-semibold">Message</span>
            <span aria-live="polite" className={tooLong ? "font-bold" : ""}>
              {capacity === null
                ? `${nf.format(used)} characters`
                : tooLong
                  ? `${nf.format(used)} of ${nf.format(capacity)}. Too long for this picture`
                  : `${nf.format(used)} of ${nf.format(capacity)} characters`}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="How much of the picture your message uses"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(fill)}
            className="mt-2 h-3 w-full overflow-hidden rounded-pill bg-ripple-mint-deep"
          >
            <div
              className={`h-full rounded-pill transition-[width] duration-200 motion-reduce:transition-none ${tooLong ? "bg-ripple-coral" : "bg-ripple-teal"}`}
              style={{ width: `${Math.max(fill, used > 0 ? 2 : 0)}%` }}
            />
          </div>

          <label htmlFor={msgId} className="mt-5 block text-sm">
            What do you want to say?
          </label>
          <textarea
            id={msgId}
            value={p.message}
            onChange={(e) => p.onMessageChange(e.target.value)}
            rows={3}
            className={`${field} mt-2 min-h-28 resize-y`}
          />
        </div>
      )}

      <button
        type="button"
        onClick={p.onSubmit}
        disabled={p.isProcessing || !p.selectedImage}
        aria-busy={p.isProcessing}
        className={`${pill} mt-6 h-auto min-h-14 w-full whitespace-normal bg-ripple-coral px-3 py-2 text-center text-sm min-[360px]:text-base leading-tight hover:brightness-95`}
      >
        {p.isProcessing ? "Working…" : encode ? "Hide it and download the PNG" : "Reveal the message"}
      </button>
      <p className="mt-4 text-sm">
        {encode
          ? "Send the PNG as a file. Chat apps that shrink photos will wipe the message."
          : "Use the original PNG. A picture that was shrunk or re-saved loses its message."}
      </p>

      {!encode && p.decodedMessage && (
        <div role="status" className="mt-6 rounded-field border-2 border-ripple-teal bg-ripple-mint-soft p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-extrabold">Revealed message</h2>
            <button
              type="button"
              onClick={p.onCopyDecoded}
              className="inline-flex h-10 items-center gap-1.5 rounded-pill border-2 border-ripple-teal px-4 text-sm font-bold hover:bg-ripple-mint-deep/60"
            >
              {p.isDecodedCopied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {p.isDecodedCopied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-3 whitespace-pre-wrap text-lg leading-relaxed [overflow-wrap:anywhere]">{p.revealedContent ?? p.decodedMessage}</p>
        </div>
      )}
    </section>
  )
}
