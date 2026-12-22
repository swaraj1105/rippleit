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
import { LARGE_FILE_BYTES, uploadPath } from "./stashFormat.ts"
import { decryptStream, encryptStream } from "./streamCrypto.ts"

/** The most one file can be. What the free monthly allowance lets through is lower (the server decides). */
export const MAX_FILE_BYTES = 4 * 1024 ** 3

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export type Api = (path: string, body?: unknown) => Promise<any>
/**
 * Uploads encrypted bytes to `pathname` and returns the file's address.
 * Small files arrive as a Blob; big ones as a stream, which the uploader sends in parts.
 */
export type PutFile = (pathname: string, data: Blob | ReadableStream<Uint8Array>, encSize: number, onProgress?: (fraction: number) => void) => Promise<{ url: string; partBytes?: number }>

export async function openRoomFlow(api: Api) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = generateRoomCode()
    const key = await generateRoomKey()
    const wrappedKey = await wrapKeyWithCode(key, code)
    try {
      const r = await api("/api/rooms", { wrappedKey, code })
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

export async function uploadFlow(api: Api, put: PutFile, roomId: string, key: CryptoKey, file: File, minutes: number, onProgress?: (fraction: number) => void) {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is over 4 GB. That is the most one file can be.`)
  const fileId = newFileId()
  const encSize = encryptedSize(file.size)
  // Big files are encrypted a chunk at a time while they upload, so they never sit in memory whole.
  const sealed = encSize > LARGE_FILE_BYTES ? encryptStream(key, file) : await encryptBlob(key, file)
  const { url, partBytes } = await put(uploadPath(roomId, fileId), sealed, encSize, onProgress)
  const name = await encryptText(key, file.name)
  await api(`/api/rooms/${roomId}/files`, { fileId, name, size: file.size, encSize, url, minutes, partBytes })
  return fileId
}

export type RemoteFile = { name: string; url: string; size: number; encSize: number }

/** Downloads one file and decrypts it. Returns the readable name and the bytes. */
export async function fetchFileFlow(key: CryptoKey, rec: RemoteFile, get: (url: string) => Promise<Blob>) {
  const [name, data] = await Promise.all([decryptText(key, rec.name), get(rec.url).then((b) => decryptBlob(key, b))])
  return { name, data }
}

/** What `streamFileFlow` writes into. fileSink.ts has the real ones. */
export type FlowSink = { write: (chunk: Uint8Array) => Promise<void>; finish: () => Promise<void>; abort: () => Promise<void> }

/**
 * Downloads a big file and decrypts it as it arrives, writing each piece to `sink`.
 * If anything fails (wrong key, damaged or cut-short file, lost connection) the sink is aborted so nothing half-written is kept.
 */
export async function streamFileFlow(key: CryptoKey, rec: RemoteFile, getStream: (url: string) => Promise<ReadableStream<Uint8Array>>, sink: FlowSink, onProgress?: (fraction: number) => void) {
  try {
    const source = await getStream(rec.url)
    await decryptStream(key, source, (c) => sink.write(c), { expectedSize: rec.encSize, onProgress: (n) => onProgress?.(Math.min(1, n / rec.encSize)) })
    await sink.finish()
  } catch (e) {
    await sink.abort()
    throw e
  }
}
