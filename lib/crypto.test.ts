// Run with: npm test   (Node's built-in test runner, no extra packages)
import { test } from "node:test"
import assert from "node:assert/strict"
import {
  CHUNK_SIZE,
  CODE_LENGTH,
  decryptBlob,
  decryptChunk,
  decryptText,
  encryptBlob,
  encryptChunk,
  encryptText,
  encryptedSize,
  exportRoomKey,
  formatRoomCode,
  generateRoomCode,
  generateRoomKey,
  importRoomKey,
  normalizeRoomCode,
  unwrapKeyWithCode,
  wrapKeyWithCode,
} from "./crypto.ts"

const bytes = (n: number) => {
  const a = new Uint8Array(n)
  for (let i = 0; i < n; i += 65536) globalThis.crypto.getRandomValues(a.subarray(i, Math.min(i + 65536, n)))
  return a
}
const same = async (a: Blob, b: Uint8Array) => Buffer.compare(Buffer.from(await a.arrayBuffer()), Buffer.from(b)) === 0

test("files of awkward sizes survive a round trip, and encryptedSize is exact", async () => {
  const key = await generateRoomKey()
  for (const size of [0, 1, 100, CHUNK_SIZE - 1, CHUNK_SIZE, CHUNK_SIZE + 1, 3 * CHUNK_SIZE + 17]) {
    const plain = bytes(size)
    const sealed = await encryptBlob(key, new Blob([plain as BlobPart]))
    assert.equal(sealed.size, encryptedSize(size), `size ${size}`)
    assert.ok(await same(await decryptBlob(key, sealed), plain), `round trip ${size}`)
  }
})

test("the encrypted bytes do not contain the original", async () => {
  const key = await generateRoomKey()
  const plain = new TextEncoder().encode("top secret top secret top secret")
  const sealed = Buffer.from(await (await encryptBlob(key, new Blob([plain as BlobPart]))).arrayBuffer())
  assert.equal(sealed.includes(Buffer.from("top secret")), false)
})

test("encrypting the same file twice gives different bytes", async () => {
  const key = await generateRoomKey()
  const file = new Blob([bytes(5000) as BlobPart])
  const a = Buffer.from(await (await encryptBlob(key, file)).arrayBuffer())
  const b = Buffer.from(await (await encryptBlob(key, file)).arrayBuffer())
  assert.notEqual(Buffer.compare(a, b), 0)
})

test("a wrong key is rejected", async () => {
  const sealed = await encryptBlob(await generateRoomKey(), new Blob([bytes(2000) as BlobPart]))
  await assert.rejects(decryptBlob(await generateRoomKey(), sealed))
})

test("a changed byte is rejected", async () => {
  const key = await generateRoomKey()
  const raw = new Uint8Array(await (await encryptBlob(key, new Blob([bytes(5000) as BlobPart]))).arrayBuffer())
  raw[100] ^= 1
  await assert.rejects(decryptBlob(key, new Blob([raw as BlobPart])))
})

test("a file cut short at a chunk boundary is rejected", async () => {
  const key = await generateRoomKey()
  const sealed = await encryptBlob(key, new Blob([bytes(3 * CHUNK_SIZE) as BlobPart]))
  const oneChunkShort = sealed.slice(0, sealed.size - (CHUNK_SIZE + 16))
  await assert.rejects(decryptBlob(key, oneChunkShort))
})

test("swapped chunks are rejected", async () => {
  const key = await generateRoomKey()
  const raw = new Uint8Array(await (await encryptBlob(key, new Blob([bytes(3 * CHUNK_SIZE) as BlobPart]))).arrayBuffer())
  const step = CHUNK_SIZE + 16
  const swapped = new Uint8Array(raw)
  swapped.set(raw.subarray(8 + step, 8 + 2 * step), 8)
  swapped.set(raw.subarray(8, 8 + step), 8 + step)
  await assert.rejects(decryptBlob(key, new Blob([swapped as BlobPart])))
})

test("chunks cannot be passed off as the last chunk", async () => {
  const key = await generateRoomKey()
  const nonce = bytes(8)
  const c = await encryptChunk(key, nonce, 0, bytes(10), false)
  await assert.rejects(decryptChunk(key, nonce, 0, c, true))
  assert.equal((await decryptChunk(key, nonce, 0, c, false)).length, 10)
})

test("file names round trip, including unicode, and are not readable", async () => {
  const key = await generateRoomKey()
  const name = "Résumé – 日本語 (final).pdf"
  const sealed = await encryptText(key, name)
  assert.equal(await decryptText(key, sealed), name)
  assert.equal(sealed.includes("pdf"), false)
  assert.match(sealed, /^[A-Za-z0-9_-]+$/)
  await assert.rejects(decryptText(await generateRoomKey(), sealed))
})

test("the room key survives export to link text and back", async () => {
  const key = await generateRoomKey()
  const text = await exportRoomKey(key)
  assert.equal(text.length, 43)
  assert.match(text, /^[A-Za-z0-9_-]+$/)
  const back = await importRoomKey(text)
  assert.equal(await decryptText(back, await encryptText(key, "hello")), "hello")
  await assert.rejects(importRoomKey("too-short"))
})

test("room codes: right length and alphabet, and not repeated", () => {
  const seen = new Set<string>()
  for (let i = 0; i < 500; i++) {
    const code = generateRoomCode()
    assert.equal(code.length, CODE_LENGTH)
    assert.match(code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/)
    seen.add(code)
  }
  assert.equal(seen.size, 500)
})

test("typed codes are cleaned up, and bad ones are refused", () => {
  assert.equal(normalizeRoomCode(" abcd-2345 "), "ABCD2345")
  assert.equal(normalizeRoomCode("ABCD 2345"), "ABCD2345")
  assert.equal(normalizeRoomCode("ABCD234"), "")
  assert.equal(normalizeRoomCode("ABCD23450"), "")
  assert.equal(normalizeRoomCode("ABCD-23O5"), "") // letter O is not in the alphabet
  assert.equal(formatRoomCode("ABCD2345"), "ABCD-2345")
})

test("the code unwraps the room key, and a wrong code does not", async () => {
  const key = await generateRoomKey()
  const fast = 1000 // real rooms use 600,000; fewer here keeps the tests quick
  const wrapped = await wrapKeyWithCode(key, "ABCD2345", fast)
  const got = await unwrapKeyWithCode(wrapped, "ABCD2345", fast)
  assert.equal(await decryptText(got, await encryptText(key, "same key")), "same key")
  await assert.rejects(unwrapKeyWithCode(wrapped, "ABCD2346", fast))
})
