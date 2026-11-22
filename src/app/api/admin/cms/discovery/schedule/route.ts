// ═══════════════════════════════════════════════════════════
// GET  /api/admin/cms/discovery/schedule           today's and yesterday's daily run, and the kill switch
// POST /api/admin/cms/discovery/schedule  { action: "resume" | "stop" | "clear-stop" }
//
// D4. Resume continues today's run where it stopped (an incomplete or interrupted
// run), within this request's time, then hands the rest on as the cron does. Stop
// sets the kill switch: every step checks it, so the run stops without a redeploy.
// Only the owner (a publisher) may resume or stop. CSRF: validateOrigin on POST.
// ═══════════════════════════════════════════════════════════

export const runtime = "nodejs";
export const maxDuration = 60;

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireAdmin, validateOrigin } from "@/lib/auth/guard";
import { isPublisher } from "@/lib/cms/publication-policy";
import { httpHandoff, runDay, scheduleStatus, STOP_KEY } from "@/lib/cms/discovery/d4-run";
import { trustedD4Store, KEEP_SECONDS } from "@/lib/cms/discovery/d4-store";
import { siteConfig } from "@/config/site";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json(await scheduleStatus());
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  if (!validateOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!isPublisher(auth.adminId)) return NextResponse.json({ error: "Only the owner can resume or stop the daily run." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { action?: string } | null;
  const t = trustedD4Store();
  if (!t.store) return NextResponse.json({ error: "No trusted store is configured, so the daily run cannot be changed." }, { status: 409 });
  if (body?.action === "stop") { await t.store.set(STOP_KEY, `stopped by ${auth.adminId} at ${new Date().toISOString()}`, KEEP_SECONDS); return NextResponse.json(await scheduleStatus()); }
  if (body?.action === "clear-stop") { await t.store.del(STOP_KEY); return NextResponse.json(await scheduleStatus()); }
  if (body?.action === "resume") {
    const result = await runDay({ trigger: "resume", deps: { handoff: httpHandoff(new URL(request.url).origin), adminUrl: siteConfig.url } });
    return NextResponse.json({ result: result.state, ...(await scheduleStatus()) });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
