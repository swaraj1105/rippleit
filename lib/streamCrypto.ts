/**
 * Streaming versions of the file encryption in crypto.ts, for files too big to hold in memory.
 * The bytes are exactly the same format as `encryptBlob` makes, so either side can read the other:
 *   [8-byte nonce][chunk][chunk]... where each chunk is up to 1 MiB of file plus a 16-byte tag.
 */
import { CHUNK_SIZE, decryptChunk, encryptChunk, newFileNonce } from "./crypto.ts"

const TAG_LEN = 16
const NONCE_LEN = 8
const STEP = CHUNK_SIZE + TAG_LEN

/** Encrypts `file` one chunk at a time as the consumer pulls, so memory stays at about one chunk. */
export function encryptStream(key: CryptoKey, file: Blob): ReadableStream<Uint8Array> {
  const nonce = newFileNonce()
  const chunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE))
  let index = -1 // -1: the nonce has not been sent yet
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (index === -1) {
        index = 0
        controller.enqueue(nonce)
        return
      }
      if (index >= chunks) {
        controller.close()
        return
      }
      const plain = new Uint8Array(await file.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE).arrayBuffer())
      controller.enqueue(await encryptChunk(key, nonce, index, plain, index === chunks - 1))
      index++
    },
  })
}

/** Collects the bytes read from a stream and hands them back in exact sizes. */
class ByteQueue {
  private parts: Uint8Array[] = []
  length = 0
  push(b: Uint8Array) {
    if (b.length) {
      this.parts.push(b)
      this.length += b.length
    }
  }
  take(n: number): Uint8Array {
    const out = new Uint8Array(n)
    let filled = 0
    while (filled < n) {
      const head = this.parts[0]
      const need = n - filled
      if (head.length <= need) {
        out.set(head, filled)
        filled += head.length
        this.parts.shift()
      } else {
        out.set(head.subarray(0, need), filled)
        this.parts[0] = head.subarray(need)
        filled += need
      }
    }
    this.length -= n
    return out
  }
}

/**
 * Decrypts a stream and passes each plain chunk to `write`. Memory stays at a few chunks however big the file is.
 * Throws if the key is wrong or the data was changed, reordered or cut short, so the caller must discard what it wrote.
 */
export async function decryptStream(
  key: CryptoKey,
  source: ReadableStream<Uint8Array>,
  write: (plain: Uint8Array) => Promise<void> | void,
  opts: { expectedSize?: number; onProgress?: (bytesRead: number) => void } = {},
): Promise<void> {
  const reader = source.getReader()
  const queue = new ByteQueue()
  let read = 0
  let done = false
  const fill = async (wanted: number) => {
    while (!done && queue.length < wanted) {
      const r = await reader.read()
      if (r.done) done = true
      else {
        queue.push(r.value)
        read += r.value.length
        opts.onProgress?.(read)
      }
    }
  }
  try {
    await fill(NONCE_LEN + TAG_LEN) // the nonce plus at least one tag's worth, however the bytes arrive
    if (queue.length < NONCE_LEN + TAG_LEN) throw new Error("This file is too short to be valid.")
    const nonce = queue.take(NONCE_LEN)
    let index = 0
    for (;;) {
      await fill(STEP + 1) // one byte more than a chunk, so we know this chunk is not the last
      if (queue.length > STEP) {
        await write(await decryptChunk(key, nonce, index++, queue.take(STEP), false))
        continue
      }
      if (queue.length < TAG_LEN) throw new Error("This file is too short to be valid.")
      await write(await decryptChunk(key, nonce, index, queue.take(queue.length), true))
      break
    }
    if (opts.expectedSize !== undefined && read !== opts.expectedSize) throw new Error("The file is the wrong size.")
  } finally {
    reader.releaseLock?.()
  }
}
