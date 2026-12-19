/** Small pure helpers shared by the Stash screens and the server. */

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

const KEY_RE = /^[A-Za-z0-9_-]{43}$/

/** Reads the room key from a link's #k=... fragment. Returns null if it is missing or malformed. */
export function parseRoomHash(hash: string): string | null {
  const m = /(?:^#|&)k=([^&]*)/.exec(hash)
  return m && KEY_RE.test(m[1]) ? m[1] : null
}

export const roomPath = (roomId: string, keyText: string) => `/r/${roomId}#k=${keyText}`
