"use client"

/**
 * Where a downloaded file is written as it is decrypted. Small files are collected in memory and saved as a normal download.
 * Big ones go straight to disk so memory stays flat: through the "Save as" dialog where the browser has one (Chrome, Edge),
 * otherwise through the browser's private file space (Firefox, Safari on a computer). Where neither exists, only moderate files fit.
 */
import { LARGE_FILE_BYTES } from "./stashFormat"

export type Sink = {
  write: (chunk: Uint8Array) => Promise<void>
  /** Call once everything is written. Hands the finished file to the user. */
  finish: () => Promise<void>
  /** Call on any failure so half a file is never left behind. */
  abort: () => Promise<void>
}

export class SaveCancelled extends Error {}

/** The most we will hold in memory on a browser that cannot write to disk. */
export const MEMORY_FALLBACK_BYTES = 300 * 1024 ** 2

export const TOO_BIG_HERE = "This file is too big for this browser. Open RippleIt in Chrome, Edge or Firefox on a computer to download it."

const OPFS_PREFIX = "rippleit-"

function download(name: string, data: Blob) {
  const url = URL.createObjectURL(data)
  const a = document.createElement("a")
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000)
}

function memorySink(name: string): Sink {
  let parts: Uint8Array[] = []
  return {
    write: async (c) => { parts.push(c) },
    finish: async () => { download(name, new Blob(parts as BlobPart[])); parts = [] },
    abort: async () => { parts = [] },
  }
}

async function pickerSink(name: string): Promise<Sink | null> {
  const w = window as any
  if (typeof w.showSaveFilePicker !== "function") return null
  let handle: any
  try {
    handle = await w.showSaveFilePicker({ suggestedName: name })
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new SaveCancelled()
    return null // blocked in this context: use another route
  }
  const stream = await handle.createWritable()
  return {
    write: (c) => stream.write(c),
    finish: () => stream.close(),
    abort: () => stream.abort().catch(() => {}),
  }
}

async function opfsSink(name: string): Promise<Sink | null> {
  try {
    const root = await navigator.storage?.getDirectory?.()
    if (!root) return null
    await clearOldTemps(root)
    const temp = `${OPFS_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2)}`
    const handle = await root.getFileHandle(temp, { create: true })
    if (typeof (handle as any).createWritable !== "function") {
      await root.removeEntry(temp).catch(() => {})
      return null
    }
    const stream = await (handle as any).createWritable()
    const drop = () => root.removeEntry(temp).catch(() => {})
    return {
      write: (c) => stream.write(c),
      finish: async () => {
        await stream.close()
        download(name, await handle.getFile())
        setTimeout(drop, 10 * 60_000) // after the browser has had time to copy it out
      },
      abort: async () => { await stream.abort().catch(() => {}); await drop() },
    }
  } catch {
    return null
  }
}

/** Temp files left by an earlier tab that was closed mid-download. */
async function clearOldTemps(root: any) {
  try {
    for await (const [entry] of root.entries()) {
      const stamp = Number(String(entry).slice(OPFS_PREFIX.length).split("-")[0])
      if (String(entry).startsWith(OPFS_PREFIX) && Date.now() - stamp > 15 * 60_000) await root.removeEntry(entry).catch(() => {})
    }
  } catch {}
}

/**
 * Opens the right sink for a file of `plainSize` bytes. Call it straight from the click, before any slow work,
 * because the "Save as" dialog only opens in response to a tap or click.
 */
export async function openSink(name: string, plainSize: number): Promise<Sink> {
  if (plainSize <= LARGE_FILE_BYTES) return memorySink(name)
  const sink = (await pickerSink(name)) ?? (await opfsSink(name))
  if (sink) return sink
  if (plainSize <= MEMORY_FALLBACK_BYTES) return memorySink(name)
  throw new Error(TOO_BIG_HERE)
}
