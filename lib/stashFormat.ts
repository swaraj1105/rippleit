/** Small pure helpers shared by the Stash screens and the server. */

/** How long a file can stay in a room, chosen by whoever adds it. */
export const FILE_MINUTES = [5, 10, 15] as const
/** A room stays open this long unless its owner ends it sooner. */
export const ROOM_TTL_MS = 24 * 60 * 60_000

export const uploadPath = (roomId: string, fileId: string) => `rooms/${roomId}/${fileId}`

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ["KB", "MB", "GB", "TB"]
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

/** Milliseconds left as m:ss, never negative. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`
}

/** A longer time left, such as "23h 41m", "12m" or "<1m". */
export function formatLong(ms: number): string {
  const mins = Math.max(0, Math.ceil(ms / 60_000))
  if (mins < 1) return "<1m"
  const h = Math.floor(mins / 60)
  return h ? `${h}h ${String(mins % 60).padStart(2, "0")}m` : `${mins}m`
}

const KEY_RE = /^[A-Za-z0-9_-]{43}$/

/** Reads the room key from a link's #k=... fragment. Returns null if it is missing or malformed. */
export function parseRoomHash(hash: string): string | null {
  const m = /(?:^#|&)k=([^&]*)/.exec(hash)
  return m && KEY_RE.test(m[1]) ? m[1] : null
}

export const roomPath = (roomId: string, keyText: string) => `/r/${roomId}#k=${keyText}`

/** Files bigger than this are encrypted and uploaded as a stream in parts, instead of in one piece in memory. */
export const LARGE_FILE_BYTES = 50 * 1024 ** 2
/** Big files go up in parts: small ones on phones and low-memory devices, large ones on computers. */
export const PART_BYTES_SMALL = 8 * 1024 ** 2
export const PART_BYTES_LARGE = 32 * 1024 ** 2
export const UPLOAD_PART_BYTES = PART_BYTES_SMALL
/** The part sizes the server will accept being told about (anything else counts as the small size). */
export const clampPartBytes = (n: unknown) => (n === PART_BYTES_LARGE ? PART_BYTES_LARGE : PART_BYTES_SMALL)

/**
 * Storage "advanced operations" an upload of this size uses: one to start and one to finish a multipart upload plus one
 * per part; small files take two.
 */
export const opsCost = (encSize: number, partBytes: number = PART_BYTES_SMALL) =>
  encSize > LARGE_FILE_BYTES ? 2 + Math.ceil(encSize / partBytes) : 2
