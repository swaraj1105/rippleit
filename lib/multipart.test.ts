import assert from "node:assert/strict"
import test from "node:test"
import { uploadInParts, type UploadPart } from "./multipart.ts"

const MB = 1024 ** 2
const patterned = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 131 + (i >> 8)) & 255)

/** Delivers `data` in irregular slices, like a network or an encrypting stream would. */
function streamOf(data: Uint8Array, slices: number[]) {
  let at = 0
  let k = 0
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= data.length) return c.close()
      const n = slices[k++ % slices.length]
      c.enqueue(data.slice(at, at + n))
      at += n
    },
  })
}

function fakeStore(opts: { failFirst?: Set<number>; delayMs?: number } = {}) {
  const got = new Map<number, Uint8Array>()
  let active = 0
  let peak = 0
  const attempts = new Map<number, number>()
  const uploadPart: UploadPart = async (partNumber, body) => {
    attempts.set(partNumber, (attempts.get(partNumber) ?? 0) + 1)
    active++
    peak = Math.max(peak, active)
    await new Promise((r) => setTimeout(r, opts.delayMs ?? 1))
    active--
    if (opts.failFirst?.has(partNumber) && attempts.get(partNumber) === 1) throw new Error("network")
    got.set(partNumber, new Uint8Array(await body.arrayBuffer()))
    return { etag: `e${partNumber}`, partNumber }
  }
  return { got, uploadPart, attempts, peak: () => peak }
}

const join = (m: Map<number, Uint8Array>) => {
  const keys = [...m.keys()].sort((a, b) => a - b)
  const out = new Uint8Array(keys.reduce((n, k) => n + m.get(k)!.length, 0))
  let at = 0
  for (const k of keys) { out.set(m.get(k)!, at); at += m.get(k)!.length }
  return out
}

test("cuts a stream into exact parts, in order, with a shorter last part", async () => {
  const data = patterned(5 * MB + 12345)
  const store = fakeStore()
  const progress: number[] = []
  const parts = await uploadInParts(streamOf(data, [1 * MB + 17, 300_000, 64]), { partBytes: 2 * MB, concurrency: 2, uploadPart: store.uploadPart, onProgress: (b) => progress.push(b) })
  assert.deepEqual(parts.map((p) => p.partNumber), [1, 2, 3])
  assert.deepEqual([...store.got.values()].map((p) => p.length), [2 * MB, 2 * MB, MB + 12345])
  assert.deepEqual(join(store.got), data)
  assert.equal(progress.at(-1), data.length)
})

test("a file that is an exact multiple of the part size has no empty last part", async () => {
  const store = fakeStore()
  const parts = await uploadInParts(streamOf(patterned(4 * MB), [MB]), { partBytes: 2 * MB, concurrency: 2, uploadPart: store.uploadPart })
  assert.equal(parts.length, 2)
})

test("never more parts in flight than allowed, and the stream is not read far ahead", async () => {
  const data = patterned(20 * MB)
  const store = fakeStore({ delayMs: 15 })
  let pulled = 0
  let at = 0
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= data.length) return c.close()
      c.enqueue(data.slice(at, at + MB)); at += MB; pulled += MB
    },
  }, { highWaterMark: 0 })
  let maxAhead = 0
  const wrapped: UploadPart = async (n, b) => { maxAhead = Math.max(maxAhead, pulled - n * 2 * MB); return store.uploadPart(n, b) }
  await uploadInParts(stream, { partBytes: 2 * MB, concurrency: 2, uploadPart: wrapped })
  assert.ok(store.peak() <= 2, `peak ${store.peak()}`)
  assert.ok(maxAhead <= 6 * MB, `read ${maxAhead} bytes ahead of the parts being sent`)
  assert.deepEqual(join(store.got), data)
})

test("a part that fails is retried and the file still arrives whole", async () => {
  const data = patterned(5 * MB)
  const store = fakeStore({ failFirst: new Set([2]) })
  await uploadInParts(streamOf(data, [MB]), { partBytes: 2 * MB, concurrency: 2, uploadPart: store.uploadPart, sleep: async () => {} })
  assert.equal(store.attempts.get(2), 2)
  assert.deepEqual(join(store.got), data)
})

test("a part that keeps failing ends the upload with its error, and nothing new is started", async () => {
  const data = patterned(20 * MB)
  let started = 0
  const uploadPart: UploadPart = async (n) => { started++; if (n === 1) throw new Error("storage down"); await new Promise((r) => setTimeout(r, 5)); return { etag: "x", partNumber: n } }
  await assert.rejects(uploadInParts(streamOf(data, [MB]), { partBytes: 2 * MB, concurrency: 2, uploadPart, retries: 2, sleep: async () => {} }), /storage down/)
  assert.ok(started < 10, `kept starting parts after failure (${started})`)
})

test("cancelling stops the upload", async () => {
  const ctl = new AbortController()
  const uploadPart: UploadPart = async (n) => { if (n === 1) ctl.abort(); return { etag: "x", partNumber: n } }
  await assert.rejects(uploadInParts(streamOf(patterned(10 * MB), [MB]), { partBytes: 2 * MB, concurrency: 1, uploadPart, signal: ctl.signal }), /cancelled/)
})
