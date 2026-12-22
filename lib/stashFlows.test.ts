// The browser steps run against the real server logic, with in-memory Firebase and Blob.
import { test } from "node:test"
import assert from "node:assert/strict"
import { decryptText, importRoomKey } from "./crypto.ts"
import { ApiError, MAX_FILE_BYTES, fetchFileFlow, streamFileFlow, joinByCodeFlow, openRoomFlow, uploadFlow, type Api, type PutFile } from "./stashFlows.ts"
import { HttpError, createRoom, lookupByCode, registerFile, type RoomRecord } from "./server/stash.ts"
import { setup } from "./server/testkit.ts"

function world() {
  const t = setup()
  const stored = new Map<string, Blob>()
  const streamed: boolean[] = []
  const apiFor = (uid: string): Api => async (path, body: any) => {
    try {
      if (path === "/api/rooms") return await createRoom(t.deps, { uid, limitKey: uid, ...body })
      if (path === "/api/rooms/lookup") return await lookupByCode(t.deps, { limitKeys: [uid], code: body.code })
      const m = /^\/api\/rooms\/([^/]+)\/files$/.exec(path)
      if (m) return await registerFile(t.deps, { uid, roomId: m[1], ...body })
      throw new Error("no such route " + path)
    } catch (e) {
      if (e instanceof HttpError) throw new ApiError(e.status, e.message)
      throw e
    }
  }
  const put: PutFile = async (pathname, data, encSize) => {
    const url = `https://store1.public.blob.vercel-storage.com/${pathname}`
    stored.set(url, data instanceof Blob ? data : await new Response(data).blob())
    streamed.push(!(data instanceof Blob))
    t.files.stored.set(url, encSize)
    return { url, partBytes: data instanceof Blob ? undefined : 32 * 1024 ** 2 }
  }
  return { t, apiFor, put, stored, streamed }
}

const file = (name: string, text: string) => new File([text], name)

test("one person opens a room, another joins by code, and files and names stay readable only with the key", async () => {
  const w = world()
  const owner = await openRoomFlow(w.apiFor("owner"))
  assert.equal(owner.keyText.length, 43)

  const joined = await joinByCodeFlow(w.apiFor("friend"), owner.code.toLowerCase())
  assert.equal(joined.roomId, owner.roomId)
  assert.equal(joined.keyText, owner.keyText) // the code unlocked the same key the link carries
  const friendKey = await importRoomKey(joined.keyText)

  await uploadFlow(w.apiFor("friend"), w.put, owner.roomId, friendKey, file("holiday plans ✈.txt", "Lisbon in May"), 10)
  await uploadFlow(w.apiFor("owner"), w.put, owner.roomId, owner.key, file("notes.md", "# hi"), 5)

  const room = await w.t.db.get<RoomRecord>(`rooms/${owner.roomId}`)
  const recs = Object.values(room!.files!)
  assert.equal(recs.length, 2)
  // what the server holds is unreadable
  assert.ok(recs.every((r) => !r.name.includes("holiday") && !r.name.includes("notes")))
  const get = async (url: string) => w.stored.get(url)!
  const got = await Promise.all(recs.map((r) => fetchFileFlow(owner.key, r, get)))
  const byName = Object.fromEntries(await Promise.all(got.map(async (g) => [g.name, await g.data.text()])))
  assert.deepEqual(byName, { "holiday plans ✈.txt": "Lisbon in May", "notes.md": "# hi" })
  // someone with the wrong key learns nothing
  const other = (await openRoomFlow(w.apiFor("stranger"))).key
  await assert.rejects(decryptText(other, recs[0].name))
})

test("a wrong or badly typed code fails with a clear message", async () => {
  const w = world()
  await openRoomFlow(w.apiFor("owner"))
  await assert.rejects(joinByCodeFlow(w.apiFor("f"), "abc"), /8 letters and numbers/)
  await assert.rejects(joinByCodeFlow(w.apiFor("f"), "ZZZZ2345"), /No open room has that code/)
})

test("a taken code is retried with a new one", async () => {
  const w = world()
  let calls = 0
  const api = w.apiFor("owner")
  const flaky: Api = async (path, body) => {
    if (path === "/api/rooms" && ++calls < 3) throw new ApiError(409, "That code is taken. Try again.")
    return api(path, body)
  }
  const room = await openRoomFlow(flaky)
  assert.equal(calls, 3)
  assert.ok(room.roomId)
})

test("files over 4 GB are refused before anything is encrypted or sent", async () => {
  const w = world()
  const owner = await openRoomFlow(w.apiFor("owner"))
  const big = { name: "big.bin", size: MAX_FILE_BYTES + 1 } as File
  await assert.rejects(uploadFlow(w.apiFor("owner"), w.put, owner.roomId, owner.key, big, 5), /over 4 GB/)
  assert.equal(w.stored.size, 0)
})

test("a big file goes up as a stream, a small one as a blob, and both read back the same", async () => {
  const w = world()
  const owner = await openRoomFlow(w.apiFor("owner"))
  const bytes = new Uint8Array(51 * 1024 ** 2)
  for (let i = 0; i < bytes.length; i += 4096) bytes[i] = i / 4096 % 251
  const bigFile = new File([bytes], "big.bin")
  await uploadFlow(w.apiFor("owner"), w.put, owner.roomId, owner.key, bigFile, 15)
  await uploadFlow(w.apiFor("owner"), w.put, owner.roomId, owner.key, file("small.txt", "hi"), 5)
  assert.deepEqual(w.streamed, [true, false])
  const room = await w.t.db.get<RoomRecord>(`rooms/${owner.roomId}`)
  const get = async (url: string) => w.stored.get(url)!
  for (const r of Object.values(room!.files!)) {
    assert.equal(w.stored.get(r.url)!.size, r.encSize) // the size we declared is the size that arrived
    const { name, data } = await fetchFileFlow(owner.key, r, get)
    if (name === "big.bin") assert.deepEqual(new Uint8Array(await data.arrayBuffer()), bytes)
    else assert.equal(await data.text(), "hi")
  }
})

const streamOf = (b: Blob) => b.stream() as ReadableStream<Uint8Array>
function memSink() {
  const out: Uint8Array[] = []
  const log = { finished: false, aborted: false }
  return { out, log, sink: { write: async (c: Uint8Array) => { out.push(c) }, finish: async () => { log.finished = true }, abort: async () => { log.aborted = true } } }
}

test("a big file streams down, decrypts to the original and reports progress; damage aborts the sink", async () => {
  const w = world()
  const owner = await openRoomFlow(w.apiFor("owner"))
  const bytes = new Uint8Array(3 * 1024 ** 2 + 123).map((_, i) => (i * 7) % 256)
  await uploadFlow(w.apiFor("owner"), w.put, owner.roomId, owner.key, new File([bytes], "x.bin"), 5)
  const rec = Object.values((await w.t.db.get<RoomRecord>(`rooms/${owner.roomId}`))!.files!)[0]
  const stored = w.stored.get(rec.url)!

  const ok = memSink()
  const seen: number[] = []
  await streamFileFlow(owner.key, rec, async () => streamOf(stored), ok.sink, (f) => seen.push(f))
  assert.deepEqual(new Uint8Array(await new Blob(ok.out as BlobPart[]).arrayBuffer()), bytes)
  assert.ok(ok.log.finished && !ok.log.aborted)
  assert.equal(seen.at(-1), 1)

  const tampered = new Uint8Array(await stored.arrayBuffer())
  tampered[2_000_000] ^= 1
  const bad = memSink()
  await assert.rejects(streamFileFlow(owner.key, rec, async () => streamOf(new Blob([tampered])), bad.sink))
  assert.ok(bad.log.aborted && !bad.log.finished)

  const cut = memSink()
  await assert.rejects(streamFileFlow(owner.key, rec, async () => streamOf(stored.slice(0, stored.size - 5000)), cut.sink))
  assert.ok(cut.log.aborted)
})
