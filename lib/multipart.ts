/**
 * Sends a stream to storage in fixed-size parts, a few at a time, without ever holding the whole file.
 * Storage calls are passed in, so this is testable without a network.
 */
export type PartResult = { etag: string; partNumber: number }
export type UploadPart = (partNumber: number, body: Blob) => Promise<PartResult>

type Options = {
  partBytes: number
  /** How many parts may be in flight at once. Memory use is about (concurrency + 1) × partBytes. */
  concurrency: number
  uploadPart: UploadPart
  /** Called with total bytes confirmed uploaded so far. */
  onProgress?: (bytes: number) => void
  /** Retries per part after the first attempt. */
  retries?: number
  signal?: AbortSignal
  /** Wait between retries; overridable so tests do not sleep. */
  sleep?: (ms: number) => Promise<void>
}

/** Pulls exactly `partBytes` from a stream at a time (the last part may be shorter). */
async function* readParts(stream: ReadableStream<Uint8Array>, partBytes: number) {
  const reader = stream.getReader()
  let pending: Uint8Array[] = []
  let have = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (value?.length) {
        pending.push(value)
        have += value.length
      }
      while (have >= partBytes || (done && have > 0)) {
        const take = Math.min(partBytes, have)
        const part = new Uint8Array(take)
        let at = 0
        while (at < take) {
          const head = pending[0]
          const n = Math.min(head.length, take - at)
          part.set(head.subarray(0, n), at)
          at += n
          if (n === head.length) pending.shift()
          else pending[0] = head.subarray(n)
        }
        have -= take
        yield part
      }
      if (done) return
    }
  } finally {
    reader.releaseLock()
  }
}

export async function uploadInParts(stream: ReadableStream<Uint8Array>, o: Options): Promise<PartResult[]> {
  const retries = o.retries ?? 3
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const results: PartResult[] = []
  const inFlight = new Set<Promise<void>>()
  let confirmed = 0
  let failure: unknown = null

  const send = async (partNumber: number, bytes: Uint8Array) => {
    const body = new Blob([bytes as BlobPart])
    for (let attempt = 0; ; attempt++) {
      if (o.signal?.aborted) throw new Error("Upload cancelled.")
      try {
        results[partNumber - 1] = await o.uploadPart(partNumber, body)
        confirmed += bytes.length
        o.onProgress?.(confirmed)
        return
      } catch (e) {
        if (attempt >= retries || o.signal?.aborted) throw e
        await sleep(500 * 2 ** attempt)
      }
    }
  }

  let n = 0
  for await (const bytes of readParts(stream, o.partBytes)) {
    if (failure) break
    if (o.signal?.aborted) throw new Error("Upload cancelled.")
    // Do not read the next part until a slot is free, so memory stays bounded.
    while (inFlight.size >= o.concurrency) await Promise.race(inFlight)
    if (failure) break
    const task: Promise<void> = send(++n, bytes)
      .catch((e) => { failure ??= e })
      .finally(() => { inFlight.delete(task) })
    inFlight.add(task)
  }
  await Promise.all(inFlight)
  if (failure) throw failure
  return results
}
