import { handleUpload, type HandleUploadBody } from "@vercel/blob/client"
import { realDeps, respond, verifyToken } from "@/lib/server/adapters"
import { HttpError, authorizeUpload } from "@/lib/server/stash"

export const runtime = "nodejs"

/**
 * Issues an upload ticket for one encrypted file. The browser sends { idToken, encSize } as the client payload
 * and uploads to `rooms/<roomId>/<fileId>`. The ticket allows exactly that path, at most that many bytes, once.
 */
export function POST(req: Request) {
  return respond(async () => {
    let body: HandleUploadBody
    try {
      body = (await req.json()) as HandleUploadBody
    } catch {
      throw new HttpError(400, "Bad request.")
    }
    return handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        let payload: { idToken?: unknown; encSize?: unknown } = {}
        try {
          payload = JSON.parse(clientPayload ?? "{}")
        } catch {}
        const uid = await verifyToken(payload.idToken)
        const encSize = Number(payload.encSize)
        const { expiresAt } = await authorizeUpload(realDeps(), { pathname, encSize })
        return {
          allowedContentTypes: ["application/octet-stream"],
          maximumSizeInBytes: encSize,
          addRandomSuffix: false,
          allowOverwrite: false,
          validUntil: Math.min(expiresAt, Date.now() + 6 * 60 * 60_000), // long enough for a multi-GB upload on a slow line; never past the room
          ttlDays: 1, // backstop: storage deletes it after a day even if our cleanup never runs
          tokenPayload: JSON.stringify({ uid }),
        }
      },
    })
  })
}
