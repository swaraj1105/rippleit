/**
 * RippleIt encryption (Web Crypto, AES-256-GCM). Runs in the browser and in Node 20+.
 *
 * Everything stored outside the browser is encrypted with a per-room key that the server never sees:
 *  - The room key travels in the link's # fragment (browsers never send the fragment to a server).
 *  - Someone joining by code gets the key by unwrapping `wrapKeyWithCode`'s output, which is stored with the room.
 *  - Files are encrypted in 1 MiB chunks so large files can be streamed later without holding them in memory.
 *  - File names are encrypted separately, so the storage provider sees only random names and sizes.
 */

export const CHUNK_SIZE = 1024 * 1024 // plaintext bytes per chunk
const TAG_LEN = 16 // AES-GCM authentication tag
const NONCE_LEN = 8 // random per-file prefix; chunk index fills the other 4 bytes of the 12-byte IV
const KEY_BITS = 256

// --- small helpers ---------------------------------------------------------

const subtle = globalThis.crypto.subtle
const enc = new TextEncoder()
const dec = new TextDecoder()

export function toBase64Url(bytes: Uint8Array): string {
  let s = ""
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

export function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/")
  const s = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

const randomBytes = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n))
const buf = (u: Uint8Array) => u as unknown as BufferSource

// --- room key --------------------------------------------------------------

export async function generateRoomKey(): Promise<CryptoKey> {
  return subtle.generateKey({ name: "AES-GCM", length: KEY_BITS }, true, ["encrypt", "decrypt"])
}

/** The key as URL-safe text (43 characters), for the link fragment. */
export async function exportRoomKey(key: CryptoKey): Promise<string> {
  return toBase64Url(new Uint8Array(await subtle.exportKey("raw", key)))
}

export async function importRoomKey(text: string): Promise<CryptoKey> {
  const raw = fromBase64Url(text)
  if (raw.length !== KEY_BITS / 8) throw new Error("That room key is not valid.")
  return subtle.importKey("raw", buf(raw), { name: "AES-GCM" }, true, ["encrypt", "decrypt"])
}

// --- text (file names, notes) ----------------------------------------------

/** Encrypts a short string. Output is URL-safe text: random IV followed by the ciphertext. */
export async function encryptText(key: CryptoKey, text: string): Promise<string> {
  const iv = randomBytes(12)
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: buf(iv) }, key, buf(enc.encode(text))))
  const out = new Uint8Array(iv.length + ct.length)
  out.set(iv, 0)
  out.set(ct, iv.length)
  return toBase64Url(out)
}

export async function decryptText(key: CryptoKey, payload: string): Promise<string> {
  const all = fromBase64Url(payload)
  if (all.length < 12 + TAG_LEN) throw new Error("Encrypted text is too short.")
  const pt = await subtle.decrypt({ name: "AES-GCM", iv: buf(all.slice(0, 12)) }, key, buf(all.slice(12)))
  return dec.decode(pt)
}

// --- files, chunk by chunk -------------------------------------------------

/** Bytes a file of `plainSize` bytes takes once encrypted. Upload tickets need this exact number. */
export function encryptedSize(plainSize: number): number {
  const chunks = Math.max(1, Math.ceil(plainSize / CHUNK_SIZE))
  return NONCE_LEN + plainSize + chunks * TAG_LEN
}

export function newFileNonce(): Uint8Array {
  return randomBytes(NONCE_LEN)
}

function chunkParams(nonce: Uint8Array, index: number, isLast: boolean) {
  const iv = new Uint8Array(12)
  iv.set(nonce, 0)
  new DataView(iv.buffer).setUint32(NONCE_LEN, index, false)
  // The last-chunk flag is authenticated, so cutting a file short makes decryption fail.
  return { name: "AES-GCM", iv: buf(iv), additionalData: buf(new Uint8Array([isLast ? 1 : 0])) } as AesGcmParams
}

export async function encryptChunk(key: CryptoKey, nonce: Uint8Array, index: number, plain: Uint8Array, isLast: boolean) {
  return new Uint8Array(await subtle.encrypt(chunkParams(nonce, index, isLast), key, buf(plain)))
}

export async function decryptChunk(key: CryptoKey, nonce: Uint8Array, index: number, cipher: Uint8Array, isLast: boolean) {
  return new Uint8Array(await subtle.decrypt(chunkParams(nonce, index, isLast), key, buf(cipher)))
}

/** Encrypts a whole file in memory: [8-byte nonce][chunk][chunk]... Fine up to a few hundred MB. */
export async function encryptBlob(key: CryptoKey, file: Blob): Promise<Blob> {
  const nonce = newFileNonce()
  const parts: BlobPart[] = [buf(nonce)]
  const chunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE))
  for (let i = 0; i < chunks; i++) {
    const plain = new Uint8Array(await file.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE).arrayBuffer())
    parts.push(buf(await encryptChunk(key, nonce, i, plain, i === chunks - 1)))
  }
  return new Blob(parts, { type: "application/octet-stream" })
}

/** Reverses `encryptBlob`. Throws if the key is wrong or the data was changed, reordered or cut short. */
export async function decryptBlob(key: CryptoKey, encrypted: Blob, type = "application/octet-stream"): Promise<Blob> {
  if (encrypted.size < NONCE_LEN + TAG_LEN) throw new Error("This file is too short to be valid.")
  const nonce = new Uint8Array(await encrypted.slice(0, NONCE_LEN).arrayBuffer())
  const body = encrypted.size - NONCE_LEN
  const step = CHUNK_SIZE + TAG_LEN
  const chunks = Math.ceil(body / step)
  const parts: BlobPart[] = []
  for (let i = 0; i < chunks; i++) {
    const start = NONCE_LEN + i * step
    const cipher = new Uint8Array(await encrypted.slice(start, Math.min(start + step, encrypted.size)).arrayBuffer())
    parts.push(buf(await decryptChunk(key, nonce, i, cipher, i === chunks - 1)))
  }
  return new Blob(parts, { type })
}

// --- room codes ------------------------------------------------------------

// No I, L, O, 0 or 1, so a code read aloud or off a screen is hard to mistype.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
export const CODE_LENGTH = 8

export function generateRoomCode(): string {
  const out: string[] = []
  const limit = 256 - (256 % CODE_ALPHABET.length) // reject values that would favour some letters
  while (out.length < CODE_LENGTH) {
    for (const b of randomBytes(16)) {
      if (b < limit && out.length < CODE_LENGTH) out.push(CODE_ALPHABET[b % CODE_ALPHABET.length])
    }
  }
  return out.join("")
}

/** Uppercases and drops spaces and dashes. Returns "" unless the result is a valid code. */
export function normalizeRoomCode(input: string): string {
  const clean = input.toUpperCase().replace(/[\s-]/g, "")
  return clean.length === CODE_LENGTH && [...clean].every((c) => CODE_ALPHABET.includes(c)) ? clean : ""
}

export const formatRoomCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`

// --- joining by code -------------------------------------------------------

export const CODE_KDF_ITERATIONS = 600_000

async function codeKey(code: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await subtle.importKey("raw", buf(enc.encode(code)), "PBKDF2", false, ["deriveKey"])
  return subtle.deriveKey(
    { name: "PBKDF2", salt: buf(salt), iterations, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: KEY_BITS },
    false,
    ["encrypt", "decrypt"],
  )
}

/** Locks the room key with the room code, so someone who has only the code can still get in. */
export async function wrapKeyWithCode(roomKey: CryptoKey, code: string, iterations = CODE_KDF_ITERATIONS): Promise<string> {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const raw = await subtle.exportKey("raw", roomKey)
  const wrapper = await codeKey(code, salt, iterations)
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: buf(iv) }, wrapper, raw))
  const out = new Uint8Array(salt.length + iv.length + ct.length)
  out.set(salt, 0)
  out.set(iv, 16)
  out.set(ct, 28)
  return toBase64Url(out)
}

/** Throws if the code is wrong. */
export async function unwrapKeyWithCode(wrapped: string, code: string, iterations = CODE_KDF_ITERATIONS): Promise<CryptoKey> {
  const all = fromBase64Url(wrapped)
  const wrapper = await codeKey(code, all.slice(0, 16), iterations)
  const raw = await subtle.decrypt({ name: "AES-GCM", iv: buf(all.slice(16, 28)) }, wrapper, buf(all.slice(28)))
  return subtle.importKey("raw", raw, { name: "AES-GCM" }, true, ["encrypt", "decrypt"])
}
