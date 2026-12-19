/** Connects the room logic (stash.ts) to the real services: Firebase Realtime Database and Vercel Blob. */
import { createHash, randomBytes } from "node:crypto"
import { cert, getApps, initializeApp } from "firebase-admin/app"
import { getAuth } from "firebase-admin/auth"
import { getDatabase } from "firebase-admin/database"
import { BlobNotFoundError, del, head, list } from "@vercel/blob"
import { HttpError, type Db, type Deps, type Files } from "./stash.ts"

function adminApp() {
  const existing = getApps()[0]
  if (existing) return existing
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  const databaseURL = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL
  if (!raw || !databaseURL) throw new HttpError(500, "The server is not set up yet.")
  let account: Record<string, unknown>
  try {
    account = JSON.parse(raw)
  } catch {
    throw new HttpError(500, "The server is not set up yet.")
  }
  return initializeApp({ credential: cert(account as Parameters<typeof cert>[0]), databaseURL })
}

function firebaseDb(): Db {
  const db = getDatabase(adminApp())
  return {
    async get<T>(path: string) {
      const snap = await db.ref(path).get()
      return snap.exists() ? (snap.val() as T) : null
    },
    async set(path, value) {
      await db.ref(path).set(value)
    },
    async remove(path) {
      await db.ref(path).remove()
    },
    async transact<T>(path: string, fn: (current: T | null) => T) {
      const result = await db.ref(path).transaction((cur) => fn((cur ?? null) as T | null))
      return result.snapshot.val() as T
    },
    async expiredRoomIds(now, limit) {
      const snap = await db.ref("rooms").orderByChild("expiresAt").endAt(now - 1).limitToFirst(limit).get()
      return snap.exists() ? Object.keys(snap.val() as object) : []
    },
  }
}

function vercelFiles(): Files {
  return {
    async size(url) {
      try {
        return (await head(url)).size
      } catch (e) {
        if (e instanceof BlobNotFoundError) return null
        throw e
      }
    },
    async deleteUrls(urls) {
      for (let i = 0; i < urls.length; i += 100) await del(urls.slice(i, i + 100))
    },
    async deletePrefix(prefix) {
      let cursor: string | undefined
      do {
        const page = await list({ prefix, limit: 1000, cursor })
        if (page.blobs.length) await del(page.blobs.map((b) => b.url))
        cursor = page.hasMore ? page.cursor : undefined
      } while (cursor)
    },
  }
}

export function realDeps(): Deps {
  return { db: firebaseDb(), files: vercelFiles(), now: Date.now, randomId: () => randomBytes(16).toString("base64url") }
}

/** Checks the "Authorization: Bearer <Firebase ID token>" header and returns the signed-in user's id. */
export async function verifyToken(idToken: unknown): Promise<string> {
  if (typeof idToken !== "string" || !idToken) throw new HttpError(401, "Sign-in is missing. Reload the page and try again.")
  try {
    return (await getAuth(adminApp()).verifyIdToken(idToken)).uid
  } catch (e) {
    if (e instanceof HttpError) throw e
    throw new HttpError(401, "Sign-in expired. Reload the page and try again.")
  }
}

export const requireUser = (req: Request) => verifyToken(req.headers.get("authorization")?.replace(/^Bearer /i, ""))

/** A short anonymous key for the caller's network address, used only for try limits. */
export function ipKey(req: Request): string {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown"
  return createHash("sha256").update(ip).digest("hex").slice(0, 32)
}

/** Runs a route body and turns thrown HttpErrors into JSON error responses. */
export async function respond(run: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await run())
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status })
    console.error(e)
    return Response.json({ error: "Something went wrong on our side. Try again." }, { status: 500 })
  }
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json()
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>
  } catch {}
  throw new HttpError(400, "Bad request.")
}
