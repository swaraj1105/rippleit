import { realDeps, respond } from "@/lib/server/adapters"
import { HttpError, sweepDueFiles, sweepExpired } from "@/lib/server/stash"

export const runtime = "nodejs"

/** Daily backstop: deletes files and rooms whose time is up. Vercel calls it with `Authorization: Bearer $CRON_SECRET`. */
export function GET(req: Request) {
  return respond(async () => {
    const secret = process.env.CRON_SECRET
    if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) throw new HttpError(401, "Not allowed.")
    const d = realDeps()
    let total = 0
    for (let n = 1; n > 0 && total < 500; ) {
      n = (await sweepDueFiles(d, 25)) + (await sweepExpired(d, 25))
      total += n
    }
    return { swept: total }
  })
}
