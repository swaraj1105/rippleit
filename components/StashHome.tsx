"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { ArrowUpRight, Loader2 } from "lucide-react"
import { formatRoomCode } from "@/lib/crypto"
import { api } from "@/lib/stashClient"
import { joinByCodeFlow, openRoomFlow } from "@/lib/stashFlows"
import { roomPath } from "@/lib/stashFormat"

// Where to go for a direct device-to-device transfer instead (GhostDrop: WebRTC, nothing stored).
const GHOSTDROP_URL = "https://ghost-drops.vercel.app/"

const pill =
  "inline-flex h-14 items-center justify-center gap-2 whitespace-nowrap rounded-pill px-6 font-body text-base font-bold text-ripple-ink transition-colors disabled:cursor-not-allowed disabled:opacity-60"
const MINUTES = [5, 10, 15] as const

/** Always gives the person something to read, even when the browser's error has no message. */
function describe(e: unknown, fallback: string): string {
  console.error(e)
  const err = e as { message?: string; name?: string }
  if (err?.message) return err.message
  return err?.name && err.name !== "Error" ? `${fallback} (${err.name})` : fallback
}

/** Dashboard: open a new room, or join one with a code. */
export function StashHome() {
  const router = useRouter()
  const [minutes, setMinutes] = useState<number>(15)
  const [opening, setOpening] = useState(false)
  const [openError, setOpenError] = useState("")
  const [code, setCode] = useState("")
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState("")

  const open = async () => {
    setOpening(true)
    setOpenError("")
    try {
      const room = await openRoomFlow(api, minutes)
      try { sessionStorage.setItem(`rippleit_code_${room.roomId}`, formatRoomCode(room.code)) } catch {}
      router.push(roomPath(room.roomId, room.keyText))
    } catch (e) {
      setOpenError(describe(e, "Could not open the room. Try again."))
      setOpening(false)
    }
  }

  const join = async (e: FormEvent) => {
    e.preventDefault()
    setJoining(true)
    setJoinError("")
    try {
      const room = await joinByCodeFlow(api, code)
      router.push(roomPath(room.roomId, room.keyText))
    } catch (err) {
      setJoinError(describe(err, "Could not join the room. Try again."))
      setJoining(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <section aria-labelledby="open-heading" className="rounded-panel bg-ripple-mint-soft p-6 md:p-8">
        <h1 id="open-heading" className="font-display text-2xl font-extrabold md:text-3xl">Open a room</h1>
        <p className="mt-2 text-base">Everyone you invite can add and download files. When the time is up, everything is deleted.</p>

        <div role="radiogroup" aria-label="How long should the room last?" className="mt-6 grid grid-cols-3 gap-3">
          {MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={minutes === m}
              onClick={() => setMinutes(m)}
              className={`inline-flex h-12 items-center justify-center rounded-pill px-3 text-base font-bold transition-colors ${
                minutes === m ? "bg-ripple-teal text-white" : "border-2 border-ripple-teal hover:bg-ripple-mint-deep/60"
              }`}
            >
              {m} min
            </button>
          ))}
        </div>

        <button type="button" onClick={open} disabled={opening} className={`${pill} mt-6 w-full bg-ripple-coral hover:brightness-95`}>
          {opening ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Opening…</> : "Open room"}
        </button>
        {openError && <p role="alert" className="mt-3 text-sm font-bold">{openError}</p>}
      </section>

      <form onSubmit={join} aria-labelledby="join-heading" className="rounded-panel border-2 border-ripple-teal p-6 md:p-8">
        <h2 id="join-heading" className="font-display text-xl font-extrabold">Have a code?</h2>
        <p className="mt-1 text-base">Type the 8 letters and numbers you were given. Or just open the link you got.</p>
        <div className="mt-4 flex flex-col gap-3 min-[480px]:flex-row">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 12))}
            aria-label="Room code"
            placeholder="ABCD-2345"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="h-14 min-w-0 rounded-field min-[480px]:flex-1 border-2 border-ripple-teal bg-ripple-mint-soft px-4 text-center font-display text-xl font-extrabold tracking-widest placeholder:font-body placeholder:text-base placeholder:font-normal placeholder:tracking-normal"
          />
          <button type="submit" disabled={joining || code.trim().length < 8} className={`${pill} border-2 border-ripple-teal hover:bg-ripple-mint-deep/60`}>
            {joining ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Joining…</> : "Join room"}
          </button>
        </div>
        {joinError && <p role="alert" className="mt-3 text-sm font-bold">{joinError}</p>}
      </form>

      <a
        href={GHOSTDROP_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={`${pill} w-full border-2 border-ripple-teal hover:bg-ripple-mint-deep/60`}
      >
        Direct transfer? Use GhostDrop <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
      </a>
    </div>
  )
}
