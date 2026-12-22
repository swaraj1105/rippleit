import { readJson, realDeps, requireUser, respond } from "@/lib/server/adapters"
import { registerFile } from "@/lib/server/stash"

export const runtime = "nodejs"

/** Lists a finished upload in the room. Body: { fileId, name, size, encSize, url, minutes, partBytes? }. */
export function POST(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return respond(async () => {
    const uid = await requireUser(req)
    const { roomId } = await ctx.params
    const b = await readJson(req)
    return registerFile(realDeps(), {
      uid,
      roomId,
      fileId: String(b.fileId ?? ""),
      name: String(b.name ?? ""),
      size: Number(b.size),
      encSize: Number(b.encSize),
      url: String(b.url ?? ""),
      minutes: Number(b.minutes),
      partBytes: Number(b.partBytes),
    })
  })
}
