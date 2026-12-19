import { test } from "node:test"
import assert from "node:assert/strict"
import { formatBytes, formatClock, parseRoomHash, roomPath } from "./stashFormat.ts"

test("sizes read naturally", () => {
  assert.equal(formatBytes(0), "0 B")
  assert.equal(formatBytes(1023), "1023 B")
  assert.equal(formatBytes(1536), "1.5 KB")
  assert.equal(formatBytes(5 * 1024 ** 2), "5.0 MB")
  assert.equal(formatBytes(150 * 1024 ** 2), "150 MB")
  assert.equal(formatBytes(1.6 * 1024 ** 3), "1.6 GB")
})

test("the countdown shows m:ss and never goes negative", () => {
  assert.equal(formatClock(15 * 60_000), "15:00")
  assert.equal(formatClock(61_000), "1:01")
  assert.equal(formatClock(59_001), "1:00") // rounds up, so it only shows 0:00 when time is really up
  assert.equal(formatClock(1), "0:01")
  assert.equal(formatClock(0), "0:00")
  assert.equal(formatClock(-5000), "0:00")
})

test("the room key is read from the link fragment, and bad ones are ignored", () => {
  const key = "A".repeat(43)
  assert.equal(parseRoomHash(`#k=${key}`), key)
  assert.equal(parseRoomHash(`#x=1&k=${key}`), key)
  assert.equal(parseRoomHash(""), null)
  assert.equal(parseRoomHash("#k=short"), null)
  assert.equal(parseRoomHash(`#k=${key}!`), null)
  assert.equal(parseRoomHash(`#k=${"A".repeat(44)}`), null)
  assert.equal(roomPath("room", key), `/r/room#k=${key}`)
})
