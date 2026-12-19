import { getApps, initializeApp, cert } from "firebase-admin/app"
import { getDatabase } from "firebase-admin/database"
import { parseServiceAccount } from "@/lib/server/adapters"

export const runtime = "nodejs"
export const maxDuration = 20

/**
 * TEMPORARY diagnostic. Delete this file once /api/rooms works.
 *   GET /api/health        -> which env vars exist, and whether the service account parses and initialises
 *   GET /api/health?db=1   -> also tries one read from the Realtime Database (5 s limit)
 * It reports only yes/no flags and short error codes, never values.
 * If ?db=1 answers with an EMPTY 500, the database connection itself is crashing the function.
 */
const has = (n: string) => Boolean(process.env[n])

export async function GET(req: Request) {
  const out: Record<string, unknown> = {
    env: {
      FIREBASE_SERVICE_ACCOUNT: has("FIREBASE_SERVICE_ACCOUNT"),
      NEXT_PUBLIC_FIREBASE_DATABASE_URL: has("NEXT_PUBLIC_FIREBASE_DATABASE_URL"),
      BLOB_READ_WRITE_TOKEN: has("BLOB_READ_WRITE_TOKEN"),
      CRON_SECRET: has("CRON_SECRET"),
    },
    node: process.version,
  }
  const dbUrl = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? ""
  out.databaseUrlLooksRight = /^https:\/\/[a-z0-9-]+\.(firebaseio\.com|[a-z0-9-]+\.firebasedatabase\.app)$/.test(dbUrl)

  let app = getApps()[0]
  try {
    const account = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT, process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL)
    out.serviceAccountProject = String(account.project_id)
    app ??= initializeApp({ credential: cert(account as Parameters<typeof cert>[0]), databaseURL: dbUrl })
    out.adminInit = "ok"
  } catch (e) {
    out.adminInit = `failed: ${String((e as Error).message).slice(0, 120)}`
    return Response.json(out)
  }

  if (new URL(req.url).searchParams.get("db")) {
    try {
      const read = getDatabase(app).ref("healthcheck").get()
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("timed out after 5 s")), 5000))
      await Promise.race([read, timeout])
      out.dbRead = "ok"
    } catch (e) {
      out.dbRead = `failed: ${String((e as Error).message).slice(0, 160)}`
    }
  }
  return Response.json(out)
}
