"use client"

/** Browser wiring for Stash: sign-in, calls to our API, the live room feed, uploads and saving files. */
import { signInAnonymously } from "firebase/auth"
import { onValue, ref } from "firebase/database"
import { upload } from "@vercel/blob/client"
import { auth, db } from "./firebase"
import { ApiError, type Api, type PutFile } from "./stashFlows"
import type { RoomRecord } from "./server/stash"

/** Waits for the silent anonymous sign-in (started in the layout) and returns a fresh ID token. */
export async function currentUser() {
  await auth.authStateReady()
  if (!auth.currentUser) await signInAnonymously(auth)
  return auth.currentUser!
}

const idToken = async () => (await currentUser()).getIdToken()

export const api: Api = async (path, body) => {
  let res: Response
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await idToken()}` },
      body: JSON.stringify(body ?? {}),
    })
  } catch {
    throw new ApiError(0, "Could not reach RippleIt. Check your connection and try again.")
  }
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, json.error ?? "Something went wrong. Try again.")
  return json
}

export const putFile: PutFile = async (pathname, data, encSize, onProgress) => {
  const result = await upload(pathname, data, {
    access: "public", // the bytes are already encrypted, and the address is random
    multipart: data instanceof ReadableStream, // streams go up in 8 MB parts; small files in one request
    handleUploadUrl: "/api/blob/upload",
    clientPayload: JSON.stringify({ idToken: await idToken(), encSize }),
    contentType: "application/octet-stream",
    onUploadProgress: (p) => onProgress?.(p.percentage / 100),
  })
  return result.url
}

export const getFile = async (url: string): Promise<Blob> => {
  const res = await fetch(url)
  if (!res.ok) throw new Error("That file is no longer available.")
  return res.blob()
}

export const getStream = async (url: string): Promise<ReadableStream<Uint8Array>> => {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error("That file is no longer available.")
  return res.body
}

/** Offset between this device's clock and the server's, so the countdown matches for everyone. */
let clockOffset = 0
export const serverNow = () => Date.now() + clockOffset

/** Live feed of a room. `data` is null when the room does not exist (or has ended). Returns an unsubscribe function. */
export function subscribeRoom(roomId: string, onData: (data: RoomRecord | null) => void, onError: (e: Error) => void) {
  let stops: Array<() => void> = []
  let cancelled = false
  currentUser()
    .then(() => {
      if (cancelled) return
      stops = [
        onValue(ref(db, ".info/serverTimeOffset"), (s) => { clockOffset = Number(s.val()) || 0 }),
        onValue(ref(db, `rooms/${roomId}`), (s) => onData(s.exists() ? (s.val() as RoomRecord) : null), onError),
      ]
    })
    .catch(onError)
  return () => {
    cancelled = true
    stops.forEach((s) => s())
  }
}

export function saveBlob(name: string, data: Blob) {
  const url = URL.createObjectURL(data)
  const a = document.createElement("a")
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
