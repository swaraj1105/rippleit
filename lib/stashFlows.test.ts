// The browser steps run against the real server logic, with in-memory Firebase and Blob.
import { test } from "node:test"
import assert from "node:assert/strict"
import { decryptText, importRoomKey } from "./crypto.ts"
import { ApiError, MAX_FILE_BYTES, fetchFileFlow, joinByCodeFlow, openRoomFlow, uploadFlow, type Api, type PutFile } from "./stashFlows.ts"
import { HttpError, createRoom, lookupByCode, registerFile, type RoomRecord } from "./server/stash.ts"
import { setup } from "./server/testkit.ts"

function world() {
  const t = setup()
  const stored = new Map<string, Blob>()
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
    stored.set(url, data)
    t.files.stored.set(url, encSize)
    return url
  }
  return { t, apiFor, put, stored }
}

const file = (name: string, text: string) => new File([text], name)

test("one person opens a room, another joins by code, and files and names stay readable only with the key", async () => {
  const w = world()
  const owner = await openRoomFlow(w.apiFor("owner"), 15)
  assert.equal(owner.keyText.length, 43)

  const joined = await joinByCodeFlow(w.apiFor("friend"), owner.code.toLowerCase())
  assert.equal(joined.roomId, owner.roomId)
  assert.equal(joined.keyText, owner.keyText) // the code unlocked the same key the link carries
  const friendKey = await importRoomKey(joined.keyText)

  await uploadFlow(w.apiFor("friend"), w.put, owner.roomId, friendKey, file("holiday plans ✈.txt", "Lisbon in May"))
  await uploadFlow(w.apiFor("owner"), w.put, owner.roomId, owner.key, file("notes.md", "# hi"))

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
  const other = (await openRoomFlow(w.apiFor("stranger"), 5)).key
  await assert.rejects(decryptText(other, recs[0].name))
})

test("a wrong or badly typed code fails with a clear message", async () => {
  const w = world()
  await openRoomFlow(w.apiFor("owner"), 10)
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
  const room = await openRoomFlow(flaky, 15)
  assert.equal(calls, 3)
  assert.ok(room.roomId)
})

test("files over the in-memory limit are refused before anything is encrypted or sent", async () => {
  const w = world()
  const owner = await openRoomFlow(w.apiFor("owner"), 15)
  const big = { name: "big.bin", size: MAX_FILE_BYTES + 1 } as File
  await assert.rejects(uploadFlow(w.apiFor("owner"), w.put, owner.roomId, owner.key, big), /over 100 MB/)
  assert.equal(w.stored.size, 0)
})
