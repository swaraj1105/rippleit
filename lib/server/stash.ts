/**
 * Stash room logic. Runs only on the server, and only touches the outside world through two small ports
 * (`Db` and `Files`), so it is tested with in-memory fakes and wired to Firebase and Vercel Blob in adapters.ts.
 *
 * What lives where:
 *   /rooms/{roomId}     public part, readable by any signed-in user who knows the id: owner, times, file list
 *   /secrets/{roomId}   the room key wrapped with the room code, plus the code itself; never readable by browsers
 *   /codes/{code}       code -> room id, never readable by browsers (lookups go through lookupByCode, which is rate limited)
 *   /meter/{YYYY-MM}    bytes counted against this month's download allowance
 *   /limits/{key}       attempt counters
 * Browsers never write to the database. Every change goes through a function here.
 */
import { CODE_LENGTH, encryptedSize, normalizeRoomCode } from "../crypto.ts"
import { FILE_MINUTES, LARGE_FILE_BYTES, ROOM_TTL_MS, clampPartBytes, opsCost, uploadPath } from "../stashFormat.ts"

// --- ports -----------------------------------------------------------------

export interface Db {
  get<T>(path: string): Promise<T | null>
  set(path: string, value: unknown): Promise<void>
  remove(path: string): Promise<void>
  /** Atomic read-modify-write, used for counters. */
  transact<T>(path: string, fn: (current: T | null) => T): Promise<T>
  /** Ids of rooms whose expiresAt is before `now`. */
  expiredRoomIds(now: number, limit: number): Promise<string[]>
  /** Keys ("roomId~fileId") of files whose time is up, from the /dueFiles index. */
  expiredFileKeys(now: number, limit: number): Promise<string[]>
}

export interface Files {
  /** Size in bytes, or null if there is no such file. */
  size(url: string): Promise<number | null>
  deleteUrls(urls: string[]): Promise<void>
  /** Deletes everything stored under a path prefix, including uploads that were never registered. */
  deletePrefix(prefix: string): Promise<void>
}

export type Deps = { db: Db; files: Files; now: () => number; randomId: () => string }

// --- limits ----------------------------------------------------------------

export const MAX_PLAIN_BYTES = 4 * 1024 ** 3
export const MAX_ENCRYPTED_BYTES = encryptedSize(MAX_PLAIN_BYTES)
export const MAX_FILES_PER_ROOM = 100
export const MONTHLY_ALLOWANCE_BYTES = 10 * 1024 ** 3 // Vercel Blob Hobby: 10 GB of downloads a month
export const MONTHLY_OPS_ALLOWANCE = 2000 // Vercel Blob Hobby: 2,000 "advanced operations" a month (uploads, parts, listing)
const SOFT_LIMIT = 0.8
const DEFAULT_ASSUMED_RECEIVERS = 5 // each upload is assumed to be downloaded this many times
const LOOKUP_ATTEMPTS = 10
const LOOKUP_WINDOW_MS = 10 * 60_000
const CREATE_ATTEMPTS = 10
const CREATE_WINDOW_MS = 60 * 60_000

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const ID_RE = /^[A-Za-z0-9_-]{22}$/
export const isId = (s: unknown): s is string => typeof s === "string" && ID_RE.test(s)

// --- types -----------------------------------------------------------------

export type FileRecord = { by: string; name: string; size: number; encSize: number; url: string; addedAt: number; expiresAt: number }
export type RoomRecord = { ownerUid: string; createdAt: number; expiresAt: number; files?: Record<string, FileRecord> }

// --- helpers ---------------------------------------------------------------

async function hit(d: Deps, key: string, max: number, windowMs: number) {
  const now = d.now()
  const state = await d.db.transact<{ n: number; start: number }>(`limits/${key}`, (cur) =>
    !cur || now - cur.start > windowMs ? { n: 1, start: now } : { n: cur.n + 1, start: cur.start },
  )
  if (state.n > max) throw new HttpError(429, "Too many tries. Wait a few minutes and try again.")
}

async function activeRoom(d: Deps, roomId: string): Promise<RoomRecord> {
  if (!isId(roomId)) throw new HttpError(404, "That room does not exist.")
  const room = await d.db.get<RoomRecord>(`rooms/${roomId}`)
  if (!room || room.expiresAt <= d.now()) throw new HttpError(404, "That room has ended.")
  return room
}

const monthKey = (now: number) => new Date(now).toISOString().slice(0, 7)

// --- meter -----------------------------------------------------------------

export function assumedReceivers(): number {
  const n = Number(process.env.STASH_ASSUMED_RECEIVERS)
  return Number.isFinite(n) && n >= 1 ? n : DEFAULT_ASSUMED_RECEIVERS
}

/**
 * Blocks an upload that would push this month's downloads or storage operations too close to the free allowances.
 * Near the limit, big files stop first and small ones keep working.
 */
export async function checkMeter(d: Deps, encSize: number) {
  const month = monthKey(d.now())
  const usedBytes = (await d.db.get<number>(`meter/${month}`)) ?? 0
  const usedOps = (await d.db.get<number>(`meterOps/${month}`)) ?? 0
  const bytes = usedBytes + encSize * assumedReceivers()
  const ops = usedOps + opsCost(encSize)
  if (bytes > MONTHLY_ALLOWANCE_BYTES || ops > MONTHLY_OPS_ALLOWANCE * 0.95) {
    throw new HttpError(503, "RippleIt has used up its free sharing for this month. Use GhostDrop for direct transfers.")
  }
  if ((bytes > MONTHLY_ALLOWANCE_BYTES * SOFT_LIMIT || ops > MONTHLY_OPS_ALLOWANCE * SOFT_LIMIT) && encSize > LARGE_FILE_BYTES) {
    throw new HttpError(503, "Big files are paused for now because this month's free sharing is almost used. Smaller files still work.")
  }
}

const addOps = (d: Deps, n: number) => d.db.transact<number>(`meterOps/${monthKey(d.now())}`, (cur) => (cur ?? 0) + n)

// --- rooms -----------------------------------------------------------------

export async function createRoom(d: Deps, a: { uid: string; limitKey: string; wrappedKey: string; code: string }) {
  const code = normalizeRoomCode(a.code)
  if (!code || code.length !== CODE_LENGTH) throw new HttpError(400, "That room code is not valid.")
  if (typeof a.wrappedKey !== "string" || a.wrappedKey.length < 40 || a.wrappedKey.length > 200) throw new HttpError(400, "Missing room key.")

  await hit(d, `create_${a.limitKey}`, CREATE_ATTEMPTS, CREATE_WINDOW_MS)
  await sweepExpired(d, 5) // cheap housekeeping; the daily job catches whatever this misses
  await sweepDueFiles(d, 10)

  const now = d.now()
  const taken = await d.db.get<{ roomId: string; expiresAt: number }>(`codes/${code}`)
  if (taken && taken.expiresAt > now) throw new HttpError(409, "That code is taken. Try again.")

  const roomId = d.randomId()
  const expiresAt = now + ROOM_TTL_MS
  await d.db.set(`secrets/${roomId}`, { wrappedKey: a.wrappedKey, code })
  await d.db.set(`codes/${code}`, { roomId, expiresAt })
  await d.db.set(`rooms/${roomId}`, { ownerUid: a.uid, createdAt: now, expiresAt })
  return { roomId, expiresAt }
}

/** Joining by code. Rate limited, and every miss looks the same. */
export async function lookupByCode(d: Deps, a: { limitKeys: string[]; code: string }) {
  for (const k of a.limitKeys) await hit(d, `lookup_${k}`, LOOKUP_ATTEMPTS, LOOKUP_WINDOW_MS)
  const code = normalizeRoomCode(a.code)
  const miss = new HttpError(404, "No open room has that code.")
  if (!code) throw miss
  const entry = await d.db.get<{ roomId: string; expiresAt: number }>(`codes/${code}`)
  if (!entry || entry.expiresAt <= d.now()) throw miss
  const secret = await d.db.get<{ wrappedKey: string }>(`secrets/${entry.roomId}`)
  if (!secret) throw miss
  return { roomId: entry.roomId, wrappedKey: secret.wrappedKey, expiresAt: entry.expiresAt }
}

// --- uploads ---------------------------------------------------------------

export { uploadPath }

/** Called before an upload ticket is issued. Throws if this upload should not happen. */
export async function authorizeUpload(d: Deps, a: { pathname: string; encSize: number }) {
  const m = /^rooms\/([A-Za-z0-9_-]{22})\/([A-Za-z0-9_-]{22})$/.exec(a.pathname)
  if (!m) throw new HttpError(400, "Bad upload path.")
  if (!Number.isInteger(a.encSize) || a.encSize < 24 || a.encSize > MAX_ENCRYPTED_BYTES) throw new HttpError(400, "That file is too large (4 GB at most).")
  const room = await activeRoom(d, m[1])
  if (Object.keys(room.files ?? {}).length >= MAX_FILES_PER_ROOM) throw new HttpError(400, "This room is full.")
  await checkMeter(d, a.encSize)
  return { roomId: m[1], fileId: m[2], expiresAt: room.expiresAt }
}

/** Called after the browser has uploaded. Confirms the file really is in storage, then lists it in the room. */
export async function registerFile(
  d: Deps,
  a: { uid: string; roomId: string; fileId: string; name: string; size: number; encSize: number; url: string; minutes: number; partBytes?: number },
) {
  const room = await activeRoom(d, a.roomId)
  if (!FILE_MINUTES.includes(a.minutes as (typeof FILE_MINUTES)[number])) throw new HttpError(400, "Pick 5, 10 or 15 minutes.")
  await sweepDueFiles(d, 10)
  if (!isId(a.fileId)) throw new HttpError(400, "Bad file id.")
  if (typeof a.name !== "string" || a.name.length < 10 || a.name.length > 1200) throw new HttpError(400, "Bad file name.")
  if (!Number.isInteger(a.size) || a.size < 0 || a.size > MAX_PLAIN_BYTES || encryptedSize(a.size) !== a.encSize) throw new HttpError(400, "Bad file size.")
  let url: URL
  try { url = new URL(a.url) } catch { throw new HttpError(400, "Bad file link.") }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".public.blob.vercel-storage.com") || decodeURIComponent(url.pathname) !== `/${uploadPath(a.roomId, a.fileId)}`) {
    throw new HttpError(400, "That link is not from this room's storage.")
  }
  if (room.files?.[a.fileId]) throw new HttpError(409, "Already added.")
  if (Object.keys(room.files ?? {}).length >= MAX_FILES_PER_ROOM) throw new HttpError(400, "This room is full.")

  const actual = await d.files.size(a.url)
  if (actual !== a.encSize) throw new HttpError(400, "The upload is missing or the wrong size.")

  // The clock starts now, once the upload is safely in storage.
  const addedAt = d.now()
  const rec: FileRecord = { by: a.uid, name: a.name, size: a.size, encSize: a.encSize, url: a.url, addedAt, expiresAt: addedAt + a.minutes * 60_000 }
  await d.db.set(`rooms/${a.roomId}/files/${a.fileId}`, rec)
  await d.db.set(`dueFiles/${dueKey(a.roomId, a.fileId)}`, { expiresAt: rec.expiresAt })
  await d.db.transact<number>(`meter/${monthKey(d.now())}`, (cur) => (cur ?? 0) + a.encSize * assumedReceivers())
  await addOps(d, opsCost(a.encSize, clampPartBytes(a.partBytes)))
  return rec
}

// --- expiring files --------------------------------------------------------

const dueKey = (roomId: string, fileId: string) => `${roomId}~${fileId}`

/** Deletes one file from storage and from its room. Safe to call twice. */
async function removeFile(d: Deps, roomId: string, fileId: string) {
  const rec = await d.db.get<FileRecord>(`rooms/${roomId}/files/${fileId}`)
  if (rec) await d.files.deleteUrls([rec.url])
  await d.db.remove(`rooms/${roomId}/files/${fileId}`)
  await d.db.remove(`dueFiles/${dueKey(roomId, fileId)}`)
}

/** Deletes files anywhere whose time is up. Returns how many. */
export async function sweepDueFiles(d: Deps, limit = 25) {
  const keys = await d.db.expiredFileKeys(d.now(), limit)
  for (const k of keys) {
    const [roomId, fileId] = k.split("~")
    if (isId(roomId) && isId(fileId)) await removeFile(d, roomId, fileId)
    else await d.db.remove(`dueFiles/${k}`)
  }
  return keys.length
}

/** Any open tab asks for this when it sees a file's time run out, so files go as soon as someone is looking. */
export async function sweepRoomFiles(d: Deps, roomId: string) {
  const room = await activeRoom(d, roomId)
  const due = Object.entries(room.files ?? {}).filter(([, f]) => f.expiresAt <= d.now())
  for (const [fileId] of due) await removeFile(d, roomId, fileId)
  return due.length
}

// --- ending rooms ----------------------------------------------------------

export async function deleteRoom(d: Deps, roomId: string) {
  const room = await d.db.get<RoomRecord>(`rooms/${roomId}`)
  for (const fileId of Object.keys(room?.files ?? {})) await d.db.remove(`dueFiles/${dueKey(roomId, fileId)}`)
  await d.files.deleteUrls(Object.values(room?.files ?? {}).map((f) => f.url))
  await d.files.deletePrefix(`rooms/${roomId}/`) // also removes uploads that were never registered
  await addOps(d, 1) // listing the room's folder counts as one operation
  const secret = await d.db.get<{ code?: string }>(`secrets/${roomId}`)
  if (secret?.code) await d.db.remove(`codes/${secret.code}`)
  await d.db.remove(`rooms/${roomId}`)
  await d.db.remove(`secrets/${roomId}`)
}

/** The creator ends the room early. */
export async function endRoom(d: Deps, a: { uid: string; roomId: string }) {
  const room = await activeRoom(d, a.roomId)
  if (room.ownerUid !== a.uid) throw new HttpError(403, "Only the person who opened the room can end it.")
  await deleteRoom(d, a.roomId)
}

/** Deletes rooms whose time is up. Returns how many. */
export async function sweepExpired(d: Deps, limit = 25) {
  const ids = await d.db.expiredRoomIds(d.now(), limit)
  for (const id of ids) await deleteRoom(d, id)
  return ids.length
}
