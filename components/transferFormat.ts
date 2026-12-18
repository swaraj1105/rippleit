"use client"

import { useEffect, useRef, useState } from "react"

export const MB = 1024 * 1024

export function formatBytes(bytes: number) {
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(1)} GB`
  if (bytes >= MB) return `${(bytes / MB).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export function formatSpeed(bytesPerSec: number) {
  return bytesPerSec >= MB ? `${(bytesPerSec / MB).toFixed(1)} MB/s` : `${Math.max(1, Math.round(bytesPerSec / 1024))} KB/s`
}

export function formatLeft(seconds: number) {
  if (seconds < 60) {
    const s = Math.max(1, Math.round(seconds))
    return `about ${s} ${s === 1 ? "second" : "seconds"} left`
  }
  if (seconds < 3600) {
    const m = Math.round(seconds / 60)
    return `about ${m} ${m === 1 ? "minute" : "minutes"} left`
  }
  const h = Math.round(seconds / 3600)
  return `about ${h} ${h === 1 ? "hour" : "hours"} left`
}

/** Smoothed speed and time left, derived from progress updates (display only). */
export function useSpeed(name: string | undefined, done: number | undefined) {
  const last = useRef<{ name: string; done: number; t: number; ema: number | null } | null>(null)
  const [speed, setSpeed] = useState<number | null>(null)

  useEffect(() => {
    if (name === undefined || done === undefined) {
      last.current = null
      setSpeed(null)
      return
    }
    const now = performance.now()
    const prev = last.current
    if (!prev || prev.name !== name || done < prev.done) {
      last.current = { name, done, t: now, ema: null }
      setSpeed(null)
      return
    }
    const dt = (now - prev.t) / 1000
    if (dt < 0.25) return // too soon for a stable reading
    const instant = (done - prev.done) / dt
    const ema = prev.ema === null ? instant : prev.ema * 0.7 + instant * 0.3
    last.current = { name, done, t: now, ema }
    setSpeed(ema)
  }, [name, done])

  return speed
}

