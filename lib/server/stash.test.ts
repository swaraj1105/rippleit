import { test } from "node:test"
import assert from "node:assert/strict"
import { encryptedSize, generateRoomCode } from "../crypto.ts"
import {
  HttpError,
  MAX_ENCRYPTED_BYTES,
  MAX_FILES_PER_ROOM,
  MONTHLY_ALLOWANCE_BYTES,
  MONTHLY_OPS_ALLOWANCE,
  authorizeUpload,
  createRoom,
  endRoom,
  lookupByCode,
  registerFile,
  sweepDueFiles,
  sweepExpired,
  sweepRoomFiles,
  uploadPath,
  type Deps,
} from "./stash.ts"

import { setup } from "./testkit.ts"

const DAY = 24 * 60 * 60_000
const WRAPPED = "w".repeat(80)
const open = (deps: Deps, over: Partial<Parameters<typeof createRoom>[1]> = {}) =>
  createRoom(deps, { uid: "owner", limitKey: "owner", wrappedKey: WRAPPED, code: generateRoomCode(), ...over })
const status = async (p: Promise<unknown>) => {
  try { await p } catch (e) { return (e as HttpError).status }
  return 0
}
const urlFor = (roomId: string, fileId: string) => `https://abc123.public.blob.vercel-storage.com/${uploadPath(roomId, fileId)}`

// --- rooms -----------------------------------------------------------------

test("a room stays open for a day", async () => {
  const { deps } = setup()
  const { expiresAt } = await open(deps)
  assert.equal(expiresAt, 1_000_000 + DAY)
})

test("a file can stay 5, 10 or 15 minutes and nothing else", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  let i = 0
  for (const m of [0, 1, 20, 60, -5, NaN]) assert.equal(await status(add(t, roomId, `f${++i}`.padEnd(22, "x"), 10, { minutes: m })), 400)
  for (const m of [5, 10, 15]) await add(t, roomId, `g${m}`.padEnd(22, "x"), 10, { minutes: m })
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
  clock.t += DAY + 60_000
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
  clock.t += DAY + 60_000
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
  clock.t += DAY + 60_000
  assert.equal(await status(authorizeUpload(deps, { pathname: ok, encSize: 1000 })), 404)
})

const add = async (t: ReturnType<typeof setup>, roomId: string, fileId: string, size: number, over: Record<string, unknown> = {}) => {
  const encSize = encryptedSize(size)
  const url = urlFor(roomId, fileId)
  t.files.stored.set(url, encSize)
  return registerFile(t.deps, { uid: "friend", roomId, fileId, name: "n".repeat(30), size, encSize, url, minutes: 15, ...over })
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
  assert.equal(await status(registerFile(t.deps, { uid: "u", roomId, fileId: f, name: "n".repeat(30), size: 100, encSize: encryptedSize(100), url: urlFor(roomId, f), minutes: 15 })), 400)
  // stored size differs from what was declared
  t.files.stored.set(urlFor(roomId, f), 999)
  assert.equal(await status(registerFile(t.deps, { uid: "u", roomId, fileId: f, name: "n".repeat(30), size: 100, encSize: encryptedSize(100), url: urlFor(roomId, f), minutes: 15 })), 400)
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
  const old = await open(t.deps, { code: "AAAA2222" })
  await add(t, old.roomId, "a".repeat(22), 10)
  t.clock.t += DAY + 60_000
  const fresh = await open(t.deps, { code: "BBBB3333" }) // opening a room also sweeps lazily
  assert.equal(await t.db.get(`rooms/${old.roomId}`), null)
  assert.equal(await t.db.get("codes/AAAA2222"), null)
  assert.ok(await t.db.get(`rooms/${fresh.roomId}`))
  assert.equal(t.files.deleted.length, 1)
  assert.equal(await sweepExpired(t.deps), 0)
})

// --- file timers -----------------------------------------------------------

const roomOf = async (t: ReturnType<typeof setup>, id: string) => t.db.get<{ files?: Record<string, { expiresAt: number }> }>(`rooms/${id}`)

test("a file's clock starts when it is added, with the minutes its adder chose", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  t.clock.t += 5_000
  const rec = await add(t, roomId, "a".repeat(22), 10, { minutes: 5 })
  assert.equal(rec.expiresAt, t.clock.t + 5 * 60_000)
  assert.deepEqual(await t.db.get(`dueFiles/${roomId}~${"a".repeat(22)}`), { expiresAt: rec.expiresAt })
})

test("each file has its own timer; the room and the other files stay", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  const short = "s".repeat(22), long = "l".repeat(22)
  await add(t, roomId, short, 10, { minutes: 5 })
  await add(t, roomId, long, 10, { minutes: 15 })
  t.clock.t += 6 * 60_000
  assert.equal(await sweepRoomFiles(t.deps, roomId), 1)
  const room = await roomOf(t, roomId)
  assert.deepEqual(Object.keys(room!.files!), [long])
  assert.deepEqual(t.files.deleted, [urlFor(roomId, short)])
  assert.equal(await t.db.get(`dueFiles/${roomId}~${short}`), null)
  assert.ok(await t.db.get(`dueFiles/${roomId}~${long}`))
  // nothing more is due yet, and the room still works
  assert.equal(await sweepRoomFiles(t.deps, roomId), 0)
  t.clock.t += 10 * 60_000
  assert.equal(await sweepRoomFiles(t.deps, roomId), 1)
  assert.equal((await roomOf(t, roomId))!.files, undefined)
  await add(t, roomId, "n".repeat(22), 10) // the room is still open for new files
})

test("the global sweep deletes due files in every room", async () => {
  const t = setup()
  const a = await open(t.deps, { code: "AAAA2222" })
  const b = await open(t.deps, { code: "BBBB3333", uid: "other", limitKey: "other" })
  await add(t, a.roomId, "a".repeat(22), 10, { minutes: 5 })
  await add(t, b.roomId, "b".repeat(22), 10, { minutes: 10 })
  t.clock.t += 7 * 60_000
  assert.equal(await sweepDueFiles(t.deps), 1)
  assert.equal(t.files.deleted.length, 1)
  t.clock.t += 5 * 60_000
  assert.equal(await sweepDueFiles(t.deps), 1)
  assert.equal(await sweepDueFiles(t.deps), 0)
})

test("opening a room or adding a file also clears files that are due", async () => {
  const t = setup()
  const a = await open(t.deps, { code: "AAAA2222" })
  await add(t, a.roomId, "a".repeat(22), 10, { minutes: 5 })
  t.clock.t += 6 * 60_000
  await add(t, a.roomId, "b".repeat(22), 10, { minutes: 15 }) // lazy sweep runs first
  assert.deepEqual(Object.keys((await roomOf(t, a.roomId))!.files!), ["b".repeat(22)])
})

test("ending a room also clears its file timers", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  await add(t, roomId, "a".repeat(22), 10)
  await endRoom(t.deps, { uid: "owner", roomId })
  assert.equal(await t.db.get("dueFiles"), null)
})

test("asking to sweep a room that has ended is refused", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  t.clock.t += DAY + 1000
  assert.equal(await status(sweepRoomFiles(t.deps, roomId)), 404)
})

// --- storage operations meter ----------------------------------------------

test("an upload is counted in storage operations: 2 for a small file, 2 plus one per 8 MB part for a big one", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  await add(t, roomId, "a".repeat(22), 1000)
  assert.equal(await t.db.get("meterOps/1970-01"), 2)
  await add(t, roomId, "b".repeat(22), 100 * 1024 ** 2)
  assert.equal(await t.db.get("meterOps/1970-01"), 2 + 2 + Math.ceil(encryptedSize(100 * 1024 ** 2) / (8 * 1024 ** 2)))
})

test("big files pause first when operations run low; small ones keep working until the hard stop", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  const path = uploadPath(roomId, "f".repeat(22))
  const big = 200 * 1024 ** 2 // 27 operations
  process.env.STASH_ASSUMED_RECEIVERS = "1"
  try {
    await t.db.set("meterOps/1970-01", MONTHLY_OPS_ALLOWANCE * 0.79)
    assert.equal(await status(authorizeUpload(t.deps, { pathname: path, encSize: big })), 503)
    assert.equal((await authorizeUpload(t.deps, { pathname: path, encSize: 1024 ** 2 })).roomId, roomId)
    await t.db.set("meterOps/1970-01", MONTHLY_OPS_ALLOWANCE * 0.95)
    assert.equal(await status(authorizeUpload(t.deps, { pathname: path, encSize: 1024 ** 2 })), 503)
    await t.db.set("meterOps/1970-01", 100)
    assert.equal((await authorizeUpload(t.deps, { pathname: path, encSize: big })).roomId, roomId)
  } finally {
    delete process.env.STASH_ASSUMED_RECEIVERS
  }
})

test("ending a room counts one operation for listing its folder", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  await endRoom(t.deps, { uid: "owner", roomId })
  assert.equal(await t.db.get("meterOps/1970-01"), 1)
})

test("32 MB parts cost a quarter of the operations; an unknown part size is counted as the small one", async () => {
  const t = setup()
  const { roomId } = await open(t.deps)
  const size = 400 * 1024 ** 2
  await add(t, roomId, "c".repeat(22), size, { partBytes: 32 * 1024 ** 2 })
  assert.equal(await t.db.get("meterOps/1970-01"), 2 + Math.ceil(encryptedSize(size) / (32 * 1024 ** 2)))
  await add(t, roomId, "d".repeat(22), size, { partBytes: 1 }) // a made-up size cannot lower the count
  assert.equal(await t.db.get("meterOps/1970-01"), 2 + Math.ceil(encryptedSize(size) / (32 * 1024 ** 2)) + 2 + Math.ceil(encryptedSize(size) / (8 * 1024 ** 2)))
})
