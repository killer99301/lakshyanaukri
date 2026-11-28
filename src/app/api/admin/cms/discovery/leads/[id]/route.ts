// ═══════════════════════════════════════════════════════════
// GET  /api/admin/cms/discovery/leads/[id]
// POST /api/admin/cms/discovery/leads/[id]   { action, reason?, note?, recruitmentId? }
//
// One lead, and the admin's review of it (N3): ready for review, needs
// source, needs correction, duplicate (of a job it was matched to), dismiss
// (with a reason), reopen. Only the lead changes, never a recruitment; a
// later collector run never changes what is recorded here.
//
// CSRF: validateOrigin required for POST.
// ═══════════════════════════════════════════════════════════

export const runtime = "nodejs";
// D3: a Prepare reads one lead's sources with Smart intake, within the function's time.
export const maxDuration = 120; // a paced preparation (C3) takes up to about a minute

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireAdmin, validateOrigin } from "@/lib/auth/guard";
import { getLead, LEAD_ACTIONS, LeadReviewError, reviewLead, type LeadAction } from "@/lib/cms/discovery/repository";
import { decideLink, linkage, LINK_ACTIONS, LinkDecisionError, type LinkAction } from "@/lib/cms/discovery/links";
import { prepareLead, PrepareError } from "@/lib/cms/discovery/prepare";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  const lead = await getLead((await params).id);
  return lead ? NextResponse.json({ lead }) : NextResponse.json({ error: "Lead not found" }, { status: 404 });
}

export async function POST(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  if (!validateOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action;
  const text = (v: unknown) => (typeof v === "string" ? v : null);
  // D3: the admin pressed Prepare (or the inbox's "Prepare the next N" asks for this lead). Never saves anything.
  if (action === "PREPARE") {
    try {
      const outcome = await prepareLead({ leadId: (await params).id, adminId: auth.adminId, manual: body?.batch !== true });
      return NextResponse.json({ outcome, lead: await getLead((await params).id) });
    } catch (err) {
      if (err instanceof PrepareError) return NextResponse.json({ error: err.message }, { status: err.status });
      console.error("[discovery/leads] prepare failed", err instanceof Error ? err.message : err);
      return NextResponse.json({ error: "The preparation could not be started. Nothing was saved." }, { status: 500 });
    }
  }
  // D2: the admin's decision on one of the lead's links (confirm, reject with a reason, revive). Linkage must be ready.
  if (typeof action === "string" && (LINK_ACTIONS as string[]).includes(action)) {
    if ((await linkage()).state !== "READY") return NextResponse.json({ error: "Lead links are not available on this site. Nothing was changed." }, { status: 409 });
    try {
      await decideLink({ leadId: (await params).id, linkId: text(body?.linkId) ?? "", adminId: auth.adminId, action: action as LinkAction, reason: text(body?.reason) });
      return NextResponse.json({ lead: await getLead((await params).id) });
    } catch (err) {
      if (err instanceof LinkDecisionError) return NextResponse.json({ error: err.message }, { status: err.status });
      console.error("[discovery/leads] link decision failed", err);
      return NextResponse.json({ error: "The decision could not be saved" }, { status: 500 });
    }
  }
  if (typeof action !== "string" || !(LEAD_ACTIONS as string[]).includes(action)) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  try {
    const lead = await reviewLead({ id: (await params).id, adminId: auth.adminId, action: action as LeadAction,
      reason: text(body?.reason), note: text(body?.note), recruitmentId: text(body?.recruitmentId) });
    return NextResponse.json({ lead });
  } catch (err) {
    if (err instanceof LeadReviewError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[discovery/leads] review failed", err);
    return NextResponse.json({ error: "The review could not be saved" }, { status: 500 });
  }
}
