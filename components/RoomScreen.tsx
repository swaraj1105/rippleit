"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Loader2 } from "lucide-react"
import { FileTimerDialog } from "@/components/FileTimerDialog"
import { NoticeDialog } from "@/components/NoticeDialog"
import { RippleDialog } from "@/components/RippleDialog"
import { RoomView, type RoomFileView, type UploadView } from "@/components/RoomView"
import { decryptText, importRoomKey } from "@/lib/crypto"
import type { RoomRecord } from "@/lib/server/stash"
import { api, currentUser, getFile, getStream, putFile, saveBlob, serverNow, subscribeRoom } from "@/lib/stashClient"
import { fetchFileFlow, streamFileFlow, uploadFlow } from "@/lib/stashFlows"
import { SaveCancelled, openSink } from "@/lib/fileSink"
import { LARGE_FILE_BYTES } from "@/lib/stashFormat"
import { parseRoomHash, roomPath } from "@/lib/stashFormat"

const panel = "mx-auto max-w-md rounded-panel bg-ripple-mint-soft p-8 text-center"
const pill = "inline-flex h-14 items-center justify-center rounded-pill px-6 font-body text-base font-bold text-ripple-ink"

function Message({ title, text, action }: { title: string; text: string; action?: boolean }) {
  return (
    <div className={panel}>
      <h1 className="font-display text-2xl font-extrabold">{title}</h1>
      <p className="mt-2 text-base">{text}</p>
      {action && (
        <Link href="/dashboard" className={`${pill} mt-6 w-full bg-ripple-coral hover:brightness-95`}>
          Open a new room
        </Link>
      )}
    </div>
  )
}

/** Connects a room to its live data. All the layout is in RoomView. */
export function RoomScreen({ roomId }: { roomId: string }) {
  const router = useRouter()
  const [keyText, setKeyText] = useState<string | null | undefined>(undefined) // undefined: not read yet
  const [key, setKey] = useState<CryptoKey | null>(null)
  const [room, setRoom] = useState<RoomRecord | null | undefined>(undefined) // undefined: loading, null: not open
  const [uid, setUid] = useState<string | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [uploads, setUploads] = useState<UploadView[]>([])
  const [busyFileId, setBusyFileId] = useState<string | null>(null)
  const [busyProgress, setBusyProgress] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const [notice, setNotice] = useState<{ title: string; message: string } | null>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [ending, setEnding] = useState(false)
  const [now, setNow] = useState(0)
  const [pending, setPending] = useState<File[] | null>(null) // files chosen, waiting for a timer
  const [minutes, setMinutes] = useState<number>(10)
  const asked = useRef(new Set<string>()) // files we already asked the server to clear
  const [code, setCode] = useState<string | undefined>()
  const [link, setLink] = useState("")
  const roomRef = useRef<RoomRecord | null | undefined>(undefined)
  roomRef.current = room

  // Read the key from the link, and the code if this device opened the room.
  useEffect(() => {
    const k = parseRoomHash(window.location.hash)
    setKeyText(k)
    if (k) setLink(`${window.location.origin}${roomPath(roomId, k)}`)
    try { setCode(sessionStorage.getItem(`rippleit_code_${roomId}`) ?? undefined) } catch {}
  }, [roomId])

  useEffect(() => {
    if (!keyText) return
    importRoomKey(keyText).then(setKey, () => setKeyText(null))
  }, [keyText])

  useEffect(() => {
    if (!keyText) return
    currentUser().then((u) => setUid(u.uid), () => {})
    return subscribeRoom(roomId, setRoom, () => setRoom(null))
  }, [roomId, keyText])

  // Countdown, from the server's clock.
  useEffect(() => {
    setNow(serverNow())
    const t = setInterval(() => setNow(serverNow()), 1000)
    return () => clearInterval(t)
  }, [])

  // File names are encrypted; open them with the room key.
  useEffect(() => {
    if (!key || !room?.files) return
    for (const [id, f] of Object.entries(room.files)) {
      if (names[id] !== undefined) continue
      decryptText(key, f.name).then(
        (n) => setNames((prev) => ({ ...prev, [id]: n })),
        () => setNames((prev) => ({ ...prev, [id]: "Unreadable file" })),
      )
    }
  }, [key, room, names])

  // When a file's time runs out, any open tab asks the server to delete it from storage (with a little jitter so
  // a room full of tabs does not all ask at the same instant).
  useEffect(() => {
    for (const [id, f] of Object.entries(room?.files ?? {})) {
      if (f.expiresAt > now || asked.current.has(id)) continue
      asked.current.add(id)
      window.setTimeout(() => api(`/api/rooms/${roomId}/sweep`).catch(() => asked.current.delete(id)), Math.random() * 2000)
    }
  }, [room, now, roomId])

  const files: RoomFileView[] = useMemo(
    () =>
      Object.entries(room?.files ?? {})
        .filter(([, f]) => f.expiresAt > now) // a file whose time is up disappears for everyone at once
        .sort(([, a], [, b]) => a.addedAt - b.addedAt)
        .map(([id, f]) => ({ id, name: names[id] ?? "…", size: f.size, mine: f.by === uid, leftMs: f.expiresAt - now })),
    [room, names, uid, now],
  )

  const patchUpload = (id: string, patch: Partial<UploadView>) =>
    setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, ...patch } : u)))

  const addFiles = useCallback(
    async (chosen: File[], minutes: number) => {
      if (!key) return
      for (const file of chosen) {
        const id = `${Date.now()}_${Math.random().toString(36).slice(2)}`
        setUploads((prev) => [...prev, { id, name: file.name, progress: 0 }])
        try {
          await uploadFlow(api, putFile, roomId, key, file, minutes, (p) => patchUpload(id, { progress: p }))
          setUploads((prev) => prev.filter((u) => u.id !== id)) // it now appears in the room's list
        } catch (e) {
          patchUpload(id, { error: (e as Error).message })
        }
      }
    },
    [key, roomId],
  )

  const open = async (id: string) => {
    const rec = roomRef.current?.files?.[id]
    if (!key || !rec) return
    if (rec.expiresAt <= serverNow()) throw new Error("expired")
    if (rec.size > LARGE_FILE_BYTES) {
      // Big file: decrypt it piece by piece straight to disk. The save dialog must open first, while the click still counts.
      const sink = await openSink(names[id] ?? "file", rec.size)
      setBusyProgress(0)
      try {
        await streamFileFlow(key, rec, getStream, sink, setBusyProgress)
      } finally {
        setBusyProgress(null)
      }
      return
    }
    const { name, data } = await fetchFileFlow(key, rec, getFile)
    saveBlob(name, data)
  }

  const download = async (id: string) => {
    setBusyFileId(id)
    try {
      await open(id)
    } catch (e) {
      if (e instanceof SaveCancelled) return
      const tooBig = (e as Error).message.startsWith("This file is too big")
      setNotice({ title: "Could not open that file", message: tooBig ? (e as Error).message : "It may have been deleted, your connection may have dropped, or your device may be out of space. Try again." })
    } finally {
      setBusyFileId(null)
    }
  }

  const downloadAll = async () => {
    for (const f of files) {
      setBusyFileId(f.id)
      try {
        await open(f.id)
      } catch (e) {
        if (e instanceof SaveCancelled) break
        setNotice({ title: "Could not open every file", message: `Stopped at ${f.name}. Try that one again.` })
        break
      }
      await new Promise((r) => setTimeout(r, 400)) // browsers ask permission for many downloads at once; space them out
    }
    setBusyFileId(null)
  }

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: "RippleIt room", text: "Join my RippleIt room to share files.", url: link })
        return
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return
    }
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setNotice({ title: "Copy this link", message: link })
    }
  }

  const end = async () => {
    setEnding(true)
    try {
      await api(`/api/rooms/${roomId}/end`)
      router.push("/dashboard")
    } catch (e) {
      setEnding(false)
      setConfirmEnd(false)
      setNotice({ title: "Could not end the room", message: (e as Error).message })
    }
  }

  // --- what to show ---
  if (keyText === undefined || (keyText && room === undefined)) {
    return (
      <div role="status" className="flex items-center justify-center gap-3 py-24 text-base font-bold">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Opening room…
      </div>
    )
  }
  if (keyText === null) {
    return <Message title="This link is missing its key" text="Ask for the link again, or open the dashboard and type the room code." action />
  }
  const remaining = (room?.expiresAt ?? 0) - now
  if (!room || remaining <= 0) {
    return <Message title="This room has ended" text="Its files have been deleted. Open a new room to share more." action />
  }

  return (
    <>
      {notice && <NoticeDialog title={notice.title} message={notice.message} onClose={() => setNotice(null)} />}
      {pending && (
        <FileTimerDialog
          files={pending}
          minutes={minutes}
          onMinutes={setMinutes}
          onCancel={() => setPending(null)}
          onConfirm={() => {
            const chosen = pending
            setPending(null)
            addFiles(chosen, minutes)
          }}
        />
      )}
      {confirmEnd && (
        <RippleDialog labelledBy="end-heading" onClose={() => !ending && setConfirmEnd(false)} className="max-w-sm">
          <h2 id="end-heading" className="font-display text-2xl font-extrabold">End this room?</h2>
          <p className="mt-2 text-base">Every file is deleted now, for everyone.</p>
          <div className="mt-6 grid grid-cols-2 gap-3">
            <button onClick={() => setConfirmEnd(false)} disabled={ending} className={`${pill} border-2 border-ripple-teal hover:bg-ripple-mint-deep/60`}>Keep it</button>
            <button onClick={end} disabled={ending} className={`${pill} bg-ripple-coral hover:brightness-95`}>{ending ? "Ending…" : "End room"}</button>
          </div>
        </RippleDialog>
      )}
      <RoomView
        roomLeftMs={remaining}
        link={link}
        code={code}
        files={files}
        uploads={uploads}
        isOwner={!!uid && room.ownerUid === uid}
        busyFileId={busyFileId}
        busyProgress={busyProgress}
        copied={copied}
        onAddFiles={(chosen) => setPending(chosen)}
        onDownload={download}
        onDownloadAll={downloadAll}
        onShare={share}
        onEnd={() => setConfirmEnd(true)}
        onDismissUpload={(id) => setUploads((prev) => prev.filter((u) => u.id !== id))}
      />
    </>
  )
}
