import { NextResponse } from "next/server";

// Always run on the server, never cache.
export const dynamic = "force-dynamic";

/**
 * SIMPLE VERSION: returns one TURN credential kept in server-only env vars.
 *
 * The username and password are NOT in the website's code or in GitHub; they
 * live only in Vercel. Anyone who calls this route can still get them, though,
 * so set a usage cap or alert in the Metered dashboard and rotate the credential
 * if usage ever looks strange.
 *
 * Server-only environment variables (never prefix with NEXT_PUBLIC_):
 *   TURN_USERNAME      the username of a credential created in the Metered dashboard
 *   TURN_PASSWORD      its password
 *   METERED_RELAY_HOST optional, defaults to global.relay.metered.ca
 *                      (on the free plan you may need standard.relay.metered.ca)
 */
const RELAY_HOST = process.env.METERED_RELAY_HOST || "global.relay.metered.ca";

// --- abuse protection (light deterrents, not real security) ---
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const hits = new Map<string, { count: number; resetAt: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  if (hits.size > 5000) {
    for (const [key, v] of hits) if (v.resetAt <= now) hits.delete(key);
  }
  const entry = hits.get(ip);
  if (!entry || entry.resetAt <= now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (rateLimited(clientIp(request))) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const username = process.env.TURN_USERNAME;
  const password = process.env.TURN_PASSWORD;
  if (!username || !password) {
    console.error("[turn-credentials] TURN_USERNAME / TURN_PASSWORD are not set");
    return NextResponse.json({ error: "Relay is not configured" }, { status: 503 });
  }

  return NextResponse.json(
    {
      iceServers: [
        {
          urls: [
            `turn:${RELAY_HOST}:80`,
            `turn:${RELAY_HOST}:80?transport=tcp`,
            `turn:${RELAY_HOST}:443`,
            `turns:${RELAY_HOST}:443?transport=tcp`, // TLS on 443: gets through strict firewalls
          ],
          username,
          credential: password,
        },
      ],
      ttlSeconds: 1800, // the browser reuses this answer for up to 30 minutes
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
