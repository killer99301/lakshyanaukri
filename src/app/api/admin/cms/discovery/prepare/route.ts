// ═══════════════════════════════════════════════════════════
// GET /api/admin/cms/discovery/prepare?next=N
//
// D3: whether automatic preparation runs on this site, today's free-tier use
// (leads, AI requests, the site's total and the headroom kept for normal CMS
// use), and the next N leads (N ≤ 5) "Prepare the next N" would prepare, in
// order. Reads only; preparing is the lead's own action (PREPARE).
// ═══════════════════════════════════════════════════════════

export const runtime = "nodejs";

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/guard";
import { nextToPrepare, preparationOverview } from "@/lib/cms/discovery/prepare";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  const n = Number(new URL(request.url).searchParams.get("next") ?? 0);
  try {
    const overview = await preparationOverview();
    const next = overview.state === "READY" && Number.isInteger(n) && n > 0 ? await nextToPrepare(n) : [];
    return NextResponse.json({ ...overview, next });
  } catch (err) {
    console.error("[discovery/prepare] overview failed", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "The preparation status could not be read" }, { status: 500 });
  }
}
