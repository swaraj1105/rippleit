import { ipKey, readJson, realDeps, requireUser, respond } from "@/lib/server/adapters"
import { lookupByCode } from "@/lib/server/stash"

export const runtime = "nodejs"

/** Joins by code. Body: { code }. Rate limited per person and per network. */
export function POST(req: Request) {
  return respond(async () => {
    const uid = await requireUser(req)
    const b = await readJson(req)
    return lookupByCode(realDeps(), { limitKeys: [`u_${uid}`, `ip_${ipKey(req)}`], code: String(b.code ?? "") })
  })
}
