"use client"

import { useId, useState, type RefObject } from "react"
import QRCode from "react-qr-code"
import { ArrowLeft, Check, Link2, Share2 } from "lucide-react"
import { Ripples } from "@/components/Ripples"

type SenderWaitingProps = {
  /** Six-digit room code. Empty while the room is still being created. */
  roomId: string
  /** Ref the parent's share handler reads the QR <svg> from. Kept mounted even when the QR is hidden. */
  qrRef: RefObject<HTMLDivElement | null>
  /** Files already queued (usually 0 while waiting; files are picked after someone connects). */
  fileCount: number
  isCopied: boolean
  /** True briefly after the share link was copied to the clipboard. */
  isLinkCopied: boolean
  linkWarning?: string | null
  onCopy: () => void
  onShare: () => void
  /** Share (or copy) a link that opens the Receive screen with this code filled in. */
  onShareLink: () => void
  onClose: () => void
}

const pill =
  "inline-flex h-14 items-center justify-center gap-2 whitespace-nowrap rounded-pill px-4 font-body text-base font-bold text-ripple-ink transition-colors disabled:cursor-not-allowed disabled:opacity-50"

/** Sender "waiting for the other device" screen. Presentation only: all behaviour comes in as props. */
export function SenderWaiting({ roomId, qrRef, fileCount, isCopied, isLinkCopied, linkWarning, onCopy, onShare, onShareLink, onClose }: SenderWaitingProps) {
  const [showQr, setShowQr] = useState(false)
  const qrId = useId()
  const ready = roomId.length === 6
  const first = ready ? roomId.slice(0, 3) : "···"
  const second = ready ? roomId.slice(3) : "···"
  const spoken = ready ? `${roomId.slice(0, 3).split("").join(" ")}, ${roomId.slice(3).split("").join(" ")}` : "not ready yet"

  const fileLine =
    fileCount > 0
      ? `${fileCount} ${fileCount === 1 ? "file" : "files"} ready.`
      : "You'll pick files once they connect."

  return (
    <section
      aria-label="Waiting for the other device"
      className="ripple-scope relative mx-auto flex min-h-[640px] w-full max-w-md flex-col overflow-hidden rounded-panel bg-ripple-mint px-6 pb-8 pt-6 font-body text-ripple-ink"
    >
      <div className="flex items-start justify-between gap-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close connection"
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill py-2.5 text-sm font-bold text-ripple-ink underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" /> <span>Close<span className="hidden min-[360px]:inline"> connection</span></span>
        </button>
        <p role="status" className="max-w-[9rem] text-right text-sm font-bold leading-snug">
          {ready ? "Waiting for the other device" : "Opening a room…"}
        </p>
      </div>

      {linkWarning && (
        <p role="alert" className="mt-4 rounded-field border border-ripple-ink/30 bg-ripple-mint-soft px-4 py-3 text-sm font-semibold">
          {linkWarning}
        </p>
      )}

      <div className="my-6 flex flex-1 items-center justify-center">
        <div className="w-[68%] [container-type:inline-size]">
          <Ripples state="waiting">
            <span aria-hidden="true" className="font-display text-[10.5cqw] font-extrabold leading-[1.1]">
              {first}
              <br />
              {second}
            </span>
            <span className="sr-only">Your code: {spoken}</span>
          </Ripples>
        </div>
      </div>

      {/* Always mounted so the share handler can read the QR from the DOM; only its visibility toggles. */}
      <div id={qrId} ref={qrRef} hidden={!showQr} className="mx-auto mb-6 w-fit rounded-panel bg-white p-4">
        {roomId && <QRCode value={roomId} size={168} aria-label={`QR code for ${spoken}`} />}
      </div>

      <h2 className="font-body text-xl font-bold leading-snug">Say these six digits out loud, or let them scan.</h2>
      <p className="mt-2 text-base">{fileLine} The ripples stop when you leave.</p>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <button type="button" onClick={onCopy} disabled={!ready} className={`${pill} bg-ripple-coral hover:brightness-95`}>
          {isCopied ? (
            <>
              <Check className="h-5 w-5" aria-hidden="true" /> Copied
            </>
          ) : (
            "Copy code"
          )}
        </button>
        <button
          type="button"
          onClick={() => setShowQr((v) => !v)}
          disabled={!ready}
          aria-expanded={showQr}
          aria-controls={qrId}
          className={`${pill} border-2 border-ripple-teal hover:bg-ripple-mint-deep/60`}
        >
          {showQr ? "Hide QR" : "Show QR"}
        </button>
      </div>
      <button
        type="button"
        onClick={onShareLink}
        disabled={!ready}
        className={`${pill} mt-3 w-full border-2 border-ripple-teal hover:bg-ripple-mint-deep/60`}
      >
        {isLinkCopied ? (
          <>
            <Check className="h-5 w-5" aria-hidden="true" /> Link copied
          </>
        ) : (
          <>
            <Link2 className="h-5 w-5" aria-hidden="true" /> Share link
          </>
        )}
      </button>
      <button
        type="button"
        onClick={onShare}
        disabled={!ready}
        className="mx-auto mt-4 inline-flex items-center gap-2 rounded-pill px-3 py-1 text-sm font-bold underline-offset-4 hover:underline disabled:opacity-50"
      >
        <Share2 className="h-4 w-4" aria-hidden="true" /> Share the code
      </button>
    </section>
  )
}
