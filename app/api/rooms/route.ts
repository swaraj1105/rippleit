import { ipKey, readJson, realDeps, requireUser, respond } from "@/lib/server/adapters"
import { createRoom } from "@/lib/server/stash"

export const runtime = "nodejs"

/** Opens a room. Body: { minutes, wrappedKey, code }. Needs a Firebase ID token. */
export function POST(req: Request) {
  return respond(async () => {
    const uid = await requireUser(req)
    const b = await readJson(req)
    return createRoom(realDeps(), {
      uid,
      limitKey: `${uid}_${ipKey(req)}`.slice(0, 80),
      minutes: Number(b.minutes),
      wrappedKey: String(b.wrappedKey ?? ""),
      code: String(b.code ?? ""),
    })
  })
}
