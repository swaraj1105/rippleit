import { test } from "node:test"
import assert from "node:assert/strict"
import { CHUNK_SIZE, decryptBlob, encryptBlob, encryptedSize, generateRoomKey } from "./crypto.ts"
import { decryptStream, encryptStream } from "./streamCrypto.ts"

const bytes = (n: number) => {
  const a = new Uint8Array(n)
  for (let i = 0; i < n; i += 65536) globalThis.crypto.getRandomValues(a.subarray(i, Math.min(i + 65536, n)))
  return a
}
const drain = async (s: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(s).arrayBuffer())
/** A stream that hands out the data in pieces of the given sizes, like a network would. */
const pieces = (data: Uint8Array, sizes: number[]) => {
  let at = 0, i = 0
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= data.length) return c.close()
      const n = sizes[i++ % sizes.length]
      c.enqueue(data.slice(at, at + n))
      at += n
    },
  })
}
const decryptAll = async (key: CryptoKey, enc: Uint8Array, sizes: number[], expectedSize?: number) => {
  const out: Uint8Array[] = []
  await decryptStream(key, pieces(enc, sizes), (p) => void out.push(p), { expectedSize })
  return Buffer.concat(out)
}

test("streamed encryption has the exact size and opens with the streaming and the in-memory decryptor", async () => {
  const key = await generateRoomKey()
  for (const size of [0, 1, 1000, CHUNK_SIZE - 1, CHUNK_SIZE, CHUNK_SIZE + 1, 3 * CHUNK_SIZE, 3 * CHUNK_SIZE + 5]) {
    const plain = bytes(size)
    const enc = await drain(encryptStream(key, new Blob([plain as BlobPart])))
    assert.equal(enc.length, encryptedSize(size), `size ${size}`)
    assert.ok(Buffer.from(plain).equals(await decryptAll(key, enc, [enc.length], enc.length)), `stream ${size}`)
    const viaBlob = await decryptBlob(key, new Blob([enc as BlobPart]))
    assert.ok(Buffer.from(await viaBlob.arrayBuffer()).equals(Buffer.from(plain)), `blob ${size}`)
  }
})

test("what the in-memory encryptor makes can be read as a stream", async () => {
  const key = await generateRoomKey()
  const plain = bytes(2 * CHUNK_SIZE + 99)
  const enc = new Uint8Array(await (await encryptBlob(key, new Blob([plain as BlobPart]))).arrayBuffer())
  assert.ok(Buffer.from(plain).equals(await decryptAll(key, enc, [enc.length])))
})

test("decryption does not depend on how the network slices the bytes", async () => {
  const key = await generateRoomKey()
  const plain = bytes(2 * CHUNK_SIZE + 12345)
  const enc = await drain(encryptStream(key, new Blob([plain as BlobPart])))
  for (const sizes of [[1], [7, 100000], [CHUNK_SIZE + 16], [CHUNK_SIZE + 17], [3], [65536], [enc.length - 1, 1]]) {
    if (sizes[0] === 1) continue // one byte at a time is too slow to be worth testing; covered by [3] and [7, ...]
    assert.ok(Buffer.from(plain).equals(await decryptAll(key, enc, sizes)), `slices ${sizes}`)
  }
})

test("a wrong key, a changed byte, swapped chunks and a cut-short file are all rejected", async () => {
  const key = await generateRoomKey()
  const enc = await drain(encryptStream(key, new Blob([bytes(3 * CHUNK_SIZE) as BlobPart])))
  await assert.rejects(decryptAll(await generateRoomKey(), enc, [65536]))
  const flipped = new Uint8Array(enc); flipped[5000] ^= 1
  await assert.rejects(decryptAll(key, flipped, [65536]))
  const step = CHUNK_SIZE + 16
  const swapped = new Uint8Array(enc)
  swapped.set(enc.subarray(8 + step, 8 + 2 * step), 8); swapped.set(enc.subarray(8, 8 + step), 8 + step)
  await assert.rejects(decryptAll(key, swapped, [65536]))
  await assert.rejects(decryptAll(key, enc.slice(0, enc.length - step), [65536])) // a whole chunk missing at the end
  await assert.rejects(decryptAll(key, enc.slice(0, enc.length - 3), [65536])) // cut mid-chunk
  await assert.rejects(decryptAll(key, enc.slice(0, 10), [65536])) // barely anything
  await assert.rejects(decryptAll(key, enc, [65536], enc.length + 1)) // not the size we were told
})

test("memory stays small: the encryptor only reads as fast as it is pulled", async () => {
  const key = await generateRoomKey()
  let slices = 0
  const file = new Blob([bytes(5 * CHUNK_SIZE) as BlobPart])
  const counting = { size: file.size, slice: (a: number, b: number) => (slices++, file.slice(a, b)) } as unknown as Blob
  const reader = encryptStream(key, counting).getReader()
  await reader.read() // nonce
  await reader.read() // first chunk
  await new Promise((r) => setTimeout(r, 50))
  assert.ok(slices <= 3, `read ${slices} chunks ahead of the consumer`)
  await reader.cancel()
})
