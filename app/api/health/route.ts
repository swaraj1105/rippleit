export const runtime = "nodejs"
export const maxDuration = 20

/**
 * TEMPORARY diagnostic. Delete this file once /api/rooms works.
 *   GET /api/health        -> loads each server dependency in turn and reports which one fails, plus env flags
 *   GET /api/health?db=1   -> also tries one read from the Realtime Database (5 s limit)
 * Reports only yes/no flags and short error text, never secret values.
 * Nothing is imported at the top of this file on purpose: an import that breaks on Vercel shows up below
 * as "failed: <message>" instead of an empty 500.
 */
const has = (n: string) => Boolean(process.env[n])
const short = (e: unknown) => String((e as Error)?.stack ?? e).split("\n").slice(0, 4).join(" | ").slice(0, 400)

async function tryImport(name: string, load: () => Promise<unknown>) {
  try {
    await load()
    return "ok"
  } catch (e) {
    return `failed: ${short(e)}`
  }
}

export async function GET(req: Request) {
  const out: Record<string, unknown> = {
    node: process.version,
    region: process.env.VERCEL_REGION ?? null,
    env: {
      FIREBASE_SERVICE_ACCOUNT: has("FIREBASE_SERVICE_ACCOUNT"),
      NEXT_PUBLIC_FIREBASE_DATABASE_URL: has("NEXT_PUBLIC_FIREBASE_DATABASE_URL"),
      BLOB_READ_WRITE_TOKEN: has("BLOB_READ_WRITE_TOKEN"),
      CRON_SECRET: has("CRON_SECRET"),
    },
  }
  try {
    const dbUrl = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? ""
    out.databaseUrlLooksRight = /^https:\/\/[a-z0-9-]+\.(firebaseio\.com|[a-z0-9-]+\.firebasedatabase\.app)$/.test(dbUrl)

    out.imports = {
      "firebase-admin/app": await tryImport("app", () => import("firebase-admin/app")),
      "firebase-admin/auth": await tryImport("auth", () => import("firebase-admin/auth")),
      "firebase-admin/database": await tryImport("database", () => import("firebase-admin/database")),
      "@vercel/blob": await tryImport("blob", () => import("@vercel/blob")),
      "lib/server/adapters": await tryImport("adapters", () => import("@/lib/server/adapters")),
    }

    const { getApps, initializeApp, cert } = await import("firebase-admin/app")
    const { parseServiceAccount } = await import("@/lib/server/adapters")
    let app = getApps()[0]
    try {
      const account = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT, process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL)
      out.serviceAccountProject = String(account.project_id)
      app ??= initializeApp({ credential: cert(account as Parameters<typeof cert>[0]), databaseURL: dbUrl })
      out.adminInit = "ok"
    } catch (e) {
      out.adminInit = `failed: ${short(e)}`
      return Response.json(out)
    }

    if (new URL(req.url).searchParams.get("db")) {
      try {
        const { getDatabase } = await import("firebase-admin/database")
        const read = getDatabase(app).ref("healthcheck").get()
        const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("timed out after 5 s")), 5000))
        await Promise.race([read, timeout])
        out.dbRead = "ok"
      } catch (e) {
        out.dbRead = `failed: ${short(e)}`
      }
    }
  } catch (e) {
    out.unexpected = short(e)
  }
  return Response.json(out)
}
