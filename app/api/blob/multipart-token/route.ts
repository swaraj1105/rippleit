import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client"
import { readJson, realDeps, requireUser, respond } from "@/lib/server/adapters"
import { authorizeUpload } from "@/lib/server/stash"

export const runtime = "nodejs"

/**
 * A token for uploading one big encrypted file in parts. Same checks and limits as the single-request ticket:
 * signed in, a live room, exactly one path, no more than the declared size, never past the room's end.
 * Body: { pathname, encSize }.
 */
export function POST(req: Request) {
  return respond(async () => {
    await requireUser(req)
    const b = await readJson(req)
    const pathname = String(b.pathname ?? "")
    const encSize = Number(b.encSize)
    const { expiresAt } = await authorizeUpload(realDeps(), { pathname, encSize })
    const clientToken = await generateClientTokenFromReadWriteToken({
      pathname,
      allowedContentTypes: ["application/octet-stream"],
      maximumSizeInBytes: encSize,
      addRandomSuffix: false,
      allowOverwrite: false,
      validUntil: Math.min(expiresAt, Date.now() + 6 * 60 * 60_000),
      ttlDays: 1,
    })
    return { clientToken }
  })
}
