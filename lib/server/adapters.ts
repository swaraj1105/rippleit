/** Connects the room logic (stash.ts) to the real services: Firebase Realtime Database and Vercel Blob. */
import { createHash, randomBytes } from "node:crypto"
import { cert, getApps, initializeApp } from "firebase-admin/app"
import { getAuth } from "firebase-admin/auth"
import { getDatabase } from "firebase-admin/database"
import { BlobNotFoundError, del, head, list } from "@vercel/blob"
import { HttpError, type Db, type Deps, type Files } from "./stash.ts"

/** Checks the server's Firebase settings. Each way they can be wrong gets its own short code, so a failure explains itself. */
export function parseServiceAccount(raw: string | undefined, databaseURL: string | undefined): Record<string, unknown> {
  const fail = (code: string, why: string) => {
    console.error(`RippleIt setup problem ${code}: ${why}`)
    return new HttpError(500, `The server is not set up yet (${code}).`)
  }
  if (!raw) throw fail("SA_MISSING", "FIREBASE_SERVICE_ACCOUNT is not set for this deployment. Add it in Vercel and redeploy.")
  if (!databaseURL) throw fail("DB_URL_MISSING", "NEXT_PUBLIC_FIREBASE_DATABASE_URL is not set for this deployment.")
  let account: Record<string, unknown>
  try {
    account = JSON.parse(raw)
  } catch {
    throw fail("SA_NOT_JSON", "FIREBASE_SERVICE_ACCOUNT is not valid JSON. Paste the whole downloaded file, nothing else.")
  }
  if (!account || typeof account !== "object" || !account.project_id || !account.client_email || !account.private_key) {
    throw fail("SA_INCOMPLETE", "FIREBASE_SERVICE_ACCOUNT is missing project_id, client_email or private_key.")
  }
  return account
}

function adminApp() {
  const existing = getApps()[0]
  if (existing) return existing
  const account = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT, process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL)
  try {
    return initializeApp({ credential: cert(account as Parameters<typeof cert>[0]), databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL })
  } catch (e) {
    console.error("RippleIt setup problem SA_REJECTED:", (e as Error).message)
    throw new HttpError(500, "The server is not set up yet (SA_REJECTED).")
  }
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
    async expiredFileKeys(now, limit) {
      const snap = await db.ref("dueFiles").orderByChild("expiresAt").endAt(now).limitToFirst(limit).get()
      return snap.exists() ? Object.keys(snap.val() as object) : []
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
    // Firebase errors carry a short code such as "app/invalid-credential"; it is safe to show and helps find the cause.
    const code = (e as { code?: unknown }).code
    const hint = typeof code === "string" && /^[A-Za-z0-9/_-]{3,60}$/.test(code) ? ` (${code})` : ""
    return Response.json({ error: `Something went wrong on our side${hint}. Try again.` }, { status: 500 })
  }
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json()
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>
  } catch {}
  throw new HttpError(400, "Bad request.")
}
