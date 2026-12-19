import { realDeps, requireUser, respond } from "@/lib/server/adapters"
import { endRoom } from "@/lib/server/stash"

export const runtime = "nodejs"

/** The person who opened the room ends it early. Everything in it is deleted. */
export function POST(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return respond(async () => {
    const uid = await requireUser(req)
    const { roomId } = await ctx.params
    await endRoom(realDeps(), { uid, roomId })
    return { ok: true }
  })
}
