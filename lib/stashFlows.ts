/**
 * The browser-side steps of Stash, written against two small functions (`api` and `putFile`) so they can be
 * tested end to end against the real server logic. stashClient.ts supplies the real ones.
 */
import {
  decryptBlob,
  decryptText,
  encryptBlob,
  encryptText,
  encryptedSize,
  exportRoomKey,
  generateRoomCode,
  generateRoomKey,
  normalizeRoomCode,
  toBase64Url,
  unwrapKeyWithCode,
  wrapKeyWithCode,
} from "./crypto.ts"
import { uploadPath } from "./stashFormat.ts"

/** Files are encrypted in memory for now, so keep them modest. Bigger files come with streaming. */
export const MAX_FILE_BYTES = 100 * 1024 ** 2

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export type Api = (path: string, body?: unknown) => Promise<any>
/** Uploads encrypted bytes to `pathname` and returns the file's address. */
export type PutFile = (pathname: string, data: Blob, encSize: number, onProgress?: (fraction: number) => void) => Promise<string>

export async function openRoomFlow(api: Api, minutes: number) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = generateRoomCode()
    const key = await generateRoomKey()
    const wrappedKey = await wrapKeyWithCode(key, code)
    try {
      const r = await api("/api/rooms", { minutes, wrappedKey, code })
      return { roomId: r.roomId as string, expiresAt: r.expiresAt as number, code, key, keyText: await exportRoomKey(key) }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) continue // that code was taken, pick another
      throw e
    }
  }
  throw new Error("Could not open a room. Try again.")
}

export async function joinByCodeFlow(api: Api, input: string) {
  const code = normalizeRoomCode(input)
  if (!code) throw new Error("Codes have 8 letters and numbers, like ABCD-2345.")
  const r = await api("/api/rooms/lookup", { code })
  let key: CryptoKey
  try {
    key = await unwrapKeyWithCode(r.wrappedKey, code)
  } catch {
    throw new Error("That code did not unlock the room.")
  }
  return { roomId: r.roomId as string, keyText: await exportRoomKey(key) }
}

export const newFileId = () => toBase64Url(globalThis.crypto.getRandomValues(new Uint8Array(16)))

export async function uploadFlow(api: Api, put: PutFile, roomId: string, key: CryptoKey, file: File, onProgress?: (fraction: number) => void) {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is over 100 MB. Bigger files are coming.`)
  const fileId = newFileId()
  const encSize = encryptedSize(file.size)
  const sealed = await encryptBlob(key, file)
  const url = await put(uploadPath(roomId, fileId), sealed, encSize, onProgress)
  const name = await encryptText(key, file.name)
  await api(`/api/rooms/${roomId}/files`, { fileId, name, size: file.size, encSize, url })
  return fileId
}

export type RemoteFile = { name: string; url: string; size: number; encSize: number }

/** Downloads one file and decrypts it. Returns the readable name and the bytes. */
export async function fetchFileFlow(key: CryptoKey, rec: RemoteFile, get: (url: string) => Promise<Blob>) {
  const [name, data] = await Promise.all([decryptText(key, rec.name), get(rec.url).then((b) => decryptBlob(key, b))])
  return { name, data }
}
