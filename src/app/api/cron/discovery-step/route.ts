// ═══════════════════════════════════════════════════════════
// POST /api/cron/discovery-step
//
// D4: one invocation of the daily discovery run (d4-run.ts). Called only by the
// attention cron (to start the day) and by a previous invocation (to continue):
//   - Accepts only "Authorization: Bearer <CRON_SECRET>" (never in the address).
//   - To continue, it also checks the day's run: today's, still running, and its
//     token (x-d4-day, x-d4-token). A start (x-d4-start: 1) needs only the secret.
//   - Answers 202 { accepted: true } at once, after those checks, and does the
//     work in its own lifetime (Next's after(), bounded by maxDuration below).
// Off (DISCOVERY_SCHEDULE unset) it accepts nothing.
// ═══════════════════════════════════════════════════════════

export const runtime = "nodejs";
// Conservative: an invocation works for at most 45 s (D4_LIMITS.budgetMs), within any plan's limit.
export const maxDuration = 120; // a paced preparation (C3) takes up to about a minute

import { NextResponse, after } from "next/server";
import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { d4Mode, httpHandoff, loadRun, runDay } from "@/lib/cms/discovery/d4-run";
import { trustedD4Store } from "@/lib/cms/discovery/d4-store";
import { todayInIndia } from "@/lib/cms/importer/discover";
import { siteConfig } from "@/config/site";

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (d4Mode() === "off") return NextResponse.json({ accepted: false, why: "switched off" }, { status: 409 });
  const t = trustedD4Store();
  if (!t.store) return NextResponse.json({ accepted: false, why: "no trusted store" }, { status: 409 });
  const start = request.headers.get("x-d4-start") === "1";
  if (!start) {
    const day = request.headers.get("x-d4-day") ?? "", token = request.headers.get("x-d4-token") ?? "";
    const run = day === todayInIndia() ? await loadRun(t.store, day) : null;
    if (!run || run.status !== "RUNNING" || !token || run.token !== token) return NextResponse.json({ accepted: false, why: "not today's running run" }, { status: 409 });
  }
  const origin = new URL(request.url).origin;
  after(async () => {
    try {
      await runDay({ trigger: start ? "cron" : "continue", deps: { handoff: httpHandoff(origin), adminUrl: siteConfig.url } });
    } catch (err) {
      console.error("[D4] step failed", err instanceof Error ? err.message : "error");
    }
  });
  return NextResponse.json({ accepted: true }, { status: 202 });
}
