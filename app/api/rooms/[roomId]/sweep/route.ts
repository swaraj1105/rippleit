import { realDeps, requireUser, respond } from "@/lib/server/adapters"
import { sweepRoomFiles } from "@/lib/server/stash"

export const runtime = "nodejs"

/** Deletes this room's files whose time has run out. Any signed-in person in the room's page may ask. */
export function POST(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return respond(async () => {
    await requireUser(req)
    const { roomId } = await ctx.params
    return { deleted: await sweepRoomFiles(realDeps(), roomId) }
  })
}
