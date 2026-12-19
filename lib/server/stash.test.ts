import { test } from "node:test"
import assert from "node:assert/strict"
import { encryptedSize, generateRoomCode } from "../crypto.ts"
import {
  HttpError,
  MAX_ENCRYPTED_BYTES,
  MAX_FILES_PER_ROOM,
  MONTHLY_ALLOWANCE_BYTES,
  authorizeUpload,
  createRoom,
  endRoom,
  lookupByCode,
  registerFile,
  sweepExpired,
  uploadPath,
  type Db,
  type Deps,
  type Files,
} from "./stash.ts"

// --- in-memory fakes -------------------------------------------------------

function fakeDb(): Db & { data: Map<string, unknown> } {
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
    let root = (data.get(top) ?? {}) as Record<string, unknown>
    let cur = root
    for (const k of keys.slice(1, -1)) cur = (cur[k] ??= {}) as Record<string, unknown>
    if (value === null) delete cur[keys[keys.length - 1]]
    else cur[keys[keys.length - 1]] = clone(value)
    data.set(top, root)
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
    async expiredRoomIds(now, limit) {
      const rooms = (data.get("rooms") ?? {}) as Record<string, { expiresAt: number }>
      return Object.entries(rooms).filter(([, r]) => r.expiresAt < now).map(([id]) => id).slice(0, limit)
    },
  }
}

function fakeFiles() {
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
const id22 = () => (++counter).toString().padStart(22, "x")

function setup(start = 1_000_000) {
  const clock = { t: start }
  const db = fakeDb()
  const files = fakeFiles()
  const deps: Deps = { db, files, now: () => clock.t, randomId: id22 }
  return { deps, db, files, clock }
}

const WRAPPED = "w".repeat(80)
const open = (deps: Deps, over: Partial<Parameters<typeof createRoom>[1]> = {}) =>
  createRoom(deps, { uid: "owner", limitKey: "owner", minutes: 15, wrappedKey: WRAPPED, code: generateRoomCode(), ...over })
const status = async (p: Promise<unknown>) => {
  try { await p } catch (e) { return (e as HttpError).status }
  return 0
}
const urlFor = (roomId: string, fileId: string) => `https://abc123.public.blob.vercel-storage.com/${uploadPath(roomId, fileId)}`

// --- rooms -----------------------------------------------------------------

test("opening a room sets its end time from the chosen minutes", async () => {
  const { deps } = setup()
  const { expiresAt } = await open(deps, { minutes: 10 })
  assert.equal(expiresAt, 1_000_000 + 10 * 60_000)
})

test("only 5, 10 or 15 minutes are allowed", async () => {
  const { deps } = setup()
  for (const m of [0, 1, 20, 60, -5, NaN]) assert.equal(await status(open(deps, { minutes: m })), 400)
})

test("a bad code or missing key is refused", async () => {
  const { deps } = setup()
  assert.equal(await status(open(deps, { code: "short" })), 400)
  assert.equal(await status(open(deps, { wrappedKey: "x" })), 400)
})

test("a code already in use is refused, but free again once its room has ended", async () => {
  const { deps, clock } = setup()
  await open(deps, { code: "ABCD2345" })
  assert.equal(await status(open(deps, { code: "ABCD2345" })), 409)
  clock.t += 16 * 60_000
  await open(deps, { code: "ABCD2345" })
})

test("opening too many rooms too quickly is limited", async () => {
  const { deps } = setup()
  for (let i = 0; i < 10; i++) await open(deps)
  assert.equal(await status(open(deps)), 429)
})

// --- joining by code -------------------------------------------------------

test("the right code returns the room and its wrapped key; typing style does not matter", async () => {
  const { deps } = setup()
  const { roomId } = await open(deps, { code: "ABCD2345" })
  const got = await lookupByCode(deps, { limitKeys: ["u1"], code: " abcd-2345 " })
  assert.equal(got.roomId, roomId)
  assert.equal(got.wrappedKey, WRAPPED)
})

test("a wrong, malformed or expired code all fail the same way", async () => {
  const { deps, clock } = setup()
  await open(deps, { code: "ABCD2345" })
  for (const code of ["ZZZZ2345", "nope", ""]) {
    const e = (await lookupByCode(deps, { limitKeys: [`k${code}`], code }).then(() => null, (x) => x)) as HttpError
    assert.equal(e.status, 404)
    assert.equal(e.message, "No open room has that code.")
  }
  clock.t += 16 * 60_000
  assert.equal(await status(lookupByCode(deps, { limitKeys: ["late"], code: "ABCD2345" })), 404)
})

test("guessing codes is limited per person", async () => {
  const { deps } = setup()
  await open(deps, { code: "ABCD2345" })
  for (let i = 0; i < 10; i++) await lookupByCode(deps, { limitKeys: ["guesser"], code: "ZZZZ2345" }).catch(() => {})
  assert.equal(await status(lookupByCode(deps, { limitKeys: ["guesser"], code: "ABCD2345" })), 429)
  // someone else is not affected
  assert.equal((await lookupByCode(deps, { limitKeys: ["friend"], code: "ABCD2345" })).wrappedKey, WRAPPED)
})

test("the limit resets after its window", async () => {
  const { deps, clock } = setup()
  await open(deps, { code: "ABCD2345" })
  for (let i = 0; i < 11; i++) await lookupByCode(deps, { limitKeys: ["g"], code: "ZZZZ2345" }).catch(() => {})
  clock.t += 11 * 60_000
  assert.equal((await lookupByCode(deps, { limitKeys: ["g"], code: "ABCD2345" })).wrappedKey, WRAPPED)
})

// --- uploads ---------------------------------------------------------------

test("upload tickets: only the right path shape, size and an open room", async () => {
  const { deps, clock } = setup()
  const { roomId } = await open(deps)
  const ok = uploadPath(roomId, "f".repeat(22))
  assert.equal((await authorizeUpload(deps, { pathname: ok, encSize: 1000 })).roomId, roomId)
  assert.equal(await status(authorizeUpload(deps, { pathname: "files/abc", encSize: 1000 })), 400)
  assert.equal(await status(authorizeUpload(deps, { pathname: `rooms/${roomId}/../x`, encSize: 1000 })), 400)
  assert.equal(await status(authorizeUpload(deps, { pathname: ok, encSize: 0 })), 400)
  assert.equal(await status(authorizeUpload(deps, { pathname: ok, encSize: 1.5 })), 400)
  assert.equal(await status(authorizeUpload(deps, { pathname: ok, encSize: MAX_ENCRYPTED_BYTES + 1 })), 400)
  assert.equal(await status(authorizeUpload(deps, { pathname: uploadPath("n".repeat(22), "f".repeat(22)), encSize: 1000 })), 404)
  // A 4 GB file is counted as 5 downloads (20 GB), more than the whole month's allowance, so it only fits when one receiver is assumed
  assert.equal(await status(authorizeUpload(deps, { pathname: ok, encSize: MAX_ENCRYPTED_BYTES })), 503)
  process.env.STASH_ASSUMED_RECEIVERS = "1"
  try {
    assert.equal((await authorizeUpload(deps, { pathname: ok, encSize: MAX_ENCRYPTED_BYTES })).roomId, roomId)
  } finally {
    delete process.env.STASH_ASSUMED_RECEIVERS
  }
  clock.t += 16 * 60_000
  assert.equal(await status(authorizeUpload(deps, { pathname: ok, encSize: 1000 })), 404)
})

const add = async (t: ReturnType<typeof setup>, roomId: string, fileId: string, size: number, over: Record<string, unknown> = {}) => {
  const encSize = encryptedSize(size)
  const url = urlFor(roomId, fileId)
  t.files.stored.set(url, encSize)
  return registerFile(t.deps, { uid: "friend", roomId, fileId, name: "n".repeat(30), size, encSize, url, ...over })
}

test("a finished upload is listed in the room and counted by the meter", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  const rec = await add(t, roomId, "a".repeat(22), 5000)
  const room = await t.db.get<{ files: Record<string, unknown> }>(`rooms/${roomId}`)
  assert.ok(room?.files?.["a".repeat(22)])
  assert.equal(rec.by, "friend")
  const used = await t.db.get<number>("meter/1970-01")
  assert.equal(used, encryptedSize(5000) * 5)
})

test("registering is refused when the file is not in storage, is the wrong size, or lies about where it is", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  const f = "a".repeat(22)
  // never uploaded
  assert.equal(await status(registerFile(t.deps, { uid: "u", roomId, fileId: f, name: "n".repeat(30), size: 100, encSize: encryptedSize(100), url: urlFor(roomId, f) })), 400)
  // stored size differs from what was declared
  t.files.stored.set(urlFor(roomId, f), 999)
  assert.equal(await status(registerFile(t.deps, { uid: "u", roomId, fileId: f, name: "n".repeat(30), size: 100, encSize: encryptedSize(100), url: urlFor(roomId, f) })), 400)
  // declared encrypted size does not match the plain size
  assert.equal(await status(add(t, roomId, "b".repeat(22), 100, { encSize: 5 })), 400)
  // a link from some other site, or another room's file
  assert.equal(await status(add(t, roomId, "c".repeat(22), 100, { url: "https://evil.example/rooms/x" })), 400)
  assert.equal(await status(add(t, roomId, "d".repeat(22), 100, { url: urlFor("o".repeat(22), "d".repeat(22)) })), 400)
  assert.equal(await status(add(t, roomId, "e".repeat(22), 100, { url: "http://abc.public.blob.vercel-storage.com/rooms/x" })), 400)
})

test("the same upload cannot be listed twice, and a room has a file limit", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  await add(t, roomId, "a".repeat(22), 10)
  assert.equal(await status(add(t, roomId, "a".repeat(22), 10)), 409)
  for (let i = 1; i < MAX_FILES_PER_ROOM; i++) await add(t, roomId, i.toString().padStart(22, "q"), 10)
  assert.equal(await status(add(t, roomId, "z".repeat(22), 10)), 400)
  assert.equal(await status(authorizeUpload(t.deps, { pathname: uploadPath(roomId, "y".repeat(22)), encSize: 1000 })), 400)
})

// --- meter -----------------------------------------------------------------

test("big files pause near the monthly allowance, and everything stops at it", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  const path = uploadPath(roomId, "f".repeat(22))
  const month = "1970-01"
  await t.db.set(`meter/${month}`, MONTHLY_ALLOWANCE_BYTES * 0.79)
  assert.equal(await status(authorizeUpload(t.deps, { pathname: path, encSize: 100 * 1024 ** 2 })), 503) // 100 MB x5 tips it past 80%
  assert.equal((await authorizeUpload(t.deps, { pathname: path, encSize: 1024 ** 2 })).roomId, roomId) // small files still fine
  await t.db.set(`meter/${month}`, MONTHLY_ALLOWANCE_BYTES - 1000)
  assert.equal(await status(authorizeUpload(t.deps, { pathname: path, encSize: 1024 ** 2 })), 503)
})

test("the meter starts fresh each month", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  await t.db.set("meter/1970-01", MONTHLY_ALLOWANCE_BYTES)
  t.clock.t = Date.UTC(1970, 1, 1)
  const r = await open(t.deps) // new month, new room
  assert.equal((await authorizeUpload(t.deps, { pathname: uploadPath(r.roomId, "f".repeat(22)), encSize: 1024 ** 2 })).roomId, r.roomId)
  void roomId
})

// --- ending rooms ----------------------------------------------------------

test("the owner can end a room: files, key, code and room are all removed", async () => {
  const t = setup()
  const { roomId } = await open(t.deps, { code: "ABCD2345" })
  await add(t, roomId, "a".repeat(22), 10)
  await endRoom(t.deps, { uid: "owner", roomId })
  assert.equal(await t.db.get(`rooms/${roomId}`), null)
  assert.equal(await t.db.get(`secrets/${roomId}`), null)
  assert.equal(await t.db.get("codes/ABCD2345"), null)
  assert.deepEqual(t.files.deleted, [urlFor(roomId, "a".repeat(22))])
  assert.deepEqual(t.files.prefixes, [`rooms/${roomId}/`])
})

test("someone else cannot end the room", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  assert.equal(await status(endRoom(t.deps, { uid: "stranger", roomId })), 403)
  assert.ok(await t.db.get(`rooms/${roomId}`))
})

test("expired rooms are swept; open ones are left alone", async () => {
  const t = setup()
  const old = await open(t.deps, { minutes: 5, code: "AAAA2222" })
  await add(t, old.roomId, "a".repeat(22), 10)
  t.clock.t += 6 * 60_000
  const fresh = await open(t.deps, { minutes: 15, code: "BBBB3333" }) // opening a room also sweeps lazily
  assert.equal(await t.db.get(`rooms/${old.roomId}`), null)
  assert.equal(await t.db.get("codes/AAAA2222"), null)
  assert.ok(await t.db.get(`rooms/${fresh.roomId}`))
  assert.equal(t.files.deleted.length, 1)
  assert.equal(await sweepExpired(t.deps), 0)
})
