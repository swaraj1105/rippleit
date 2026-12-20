// In-memory stand-ins for Firebase and Vercel Blob, shared by the tests.
import type { Db, Deps, Files } from "./stash.ts"

export function fakeDb(): Db & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>()
  const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))
  // Paths are nested like Firebase: setting "rooms/a/files/b" changes the object at "rooms/a".
  const read = (path: string): unknown => {
    let cur: unknown = Object.fromEntries(data)
    for (const k of path.split("/")) {
      if (cur == null || typeof cur !== "object") return null
      cur = (cur as Record<string, unknown>)[k]
    }
    return cur ?? null
  }
  const write = (path: string, value: unknown) => {
    const keys = path.split("/")
    const top = keys[0]
    if (keys.length === 1) return value === null ? void data.delete(top) : void data.set(top, clone(value))
    const root = (data.get(top) ?? {}) as Record<string, unknown>
    const trail: Array<[Record<string, unknown>, string]> = []
    let cur = root
    for (const k of keys.slice(1, -1)) {
      trail.push([cur, k])
      cur = (cur[k] ??= {}) as Record<string, unknown>
    }
    const last = keys[keys.length - 1]
    if (value === null) delete cur[last]
    else cur[last] = clone(value)
    // Like Firebase, a node with nothing in it does not exist, so tidy up empty parents.
    for (let i = trail.length - 1; i >= 0; i--) {
      const [parent, k] = trail[i]
      if (Object.keys(parent[k] as object).length === 0) delete parent[k]
    }
    if (Object.keys(root).length === 0) data.delete(top)
    else data.set(top, root)
  }
  return {
    data,
    async get<T>(path: string) { return clone(read(path)) as T | null },
    async set(path, value) { write(path, value) },
    async remove(path) { write(path, null) },
    async transact<T>(path: string, fn: (c: T | null) => T) {
      const next = fn(clone(read(path)) as T | null)
      write(path, next)
      return clone(next)
    },
    async expiredFileKeys(now, limit) {
      const due = (data.get("dueFiles") ?? {}) as Record<string, { expiresAt: number }>
      return Object.entries(due).filter(([, r]) => r.expiresAt <= now).map(([k]) => k).slice(0, limit)
    },
    async expiredRoomIds(now, limit) {
      const rooms = (data.get("rooms") ?? {}) as Record<string, { expiresAt: number }>
      return Object.entries(rooms).filter(([, r]) => r.expiresAt < now).map(([id]) => id).slice(0, limit)
    },
  }
}

export function fakeFiles() {
  const stored = new Map<string, number>() // url -> size
  const deleted: string[] = []
  const prefixes: string[] = []
  const files: Files & { stored: typeof stored; deleted: string[]; prefixes: string[] } = {
    stored, deleted, prefixes,
    async size(url) { return stored.get(url) ?? null },
    async deleteUrls(urls) { for (const u of urls) { stored.delete(u); deleted.push(u) } },
    async deletePrefix(p) { prefixes.push(p) },
  }
  return files
}

let counter = 0
export const id22 = () => (++counter).toString().padStart(22, "x")

export function setup(start = 1_000_000) {
  const clock = { t: start }
  const db = fakeDb()
  const files = fakeFiles()
  const deps: Deps = { db, files, now: () => clock.t, randomId: id22 }
  return { deps, db, files, clock }
}

