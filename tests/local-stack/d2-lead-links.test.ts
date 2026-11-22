// ═══════════════════════════════════════════════════════════
// D2: lead outcome links (owner-approved design revision 2, 21 Nov 2026)
//
// Through the real migration, preview, apply, inbox and collector code on the
// in-memory test database (PGlite), with the AI off. The links table starts
// ABSENT, as in production today: linkage off, then on without the table,
// then the migration rehearsal, backfill, links, applies, deletion paths and
// rollback by switching linkage off. No network, no Neon, no production.
//
// Declared checks (expectChecks): a check that does not run is a failure.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/d2-lead-links.test.ts
// ═══════════════════════════════════════════════════════════

import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { boot, check, expectChecks, section, summary } from "./boot";

const S = {
  A: "A: linkage off (table absent): the CMS as before",
  B: "B: linkage on, table absent: nothing lead-linked is lost",
  C: "C: migration rehearsal",
  D: "D: backfill at activation",
  E: "E: link store",
  F: "F: applies with linkage on",
  G: "G: deletion and cleanup paths",
  H: "H: rollback",
  I: "I: a failed install changes nothing",
};
expectChecks(S.A, [
  "A1 linkage is off; a lead-opened import saves as before, its checked lead recorded on the import only",
  "A2 a forged lead id is ignored, not recorded, and nothing is refused",
  "A3 the inbox reads leads with no link query (the table is absent)",
]);
expectChecks(S.B, [
  "B1 switched on without the table: unavailable, the missing table said",
  "B2 a lead-opened save is refused, nothing saved, until the admin decides",
  "B3 a too-short reason is refused too",
  "B4 the admin's explicit choice saves without the lead, recorded on the job",
  "B5 an import not opened from a lead is unaffected",
]);
expectChecks(S.C, [
  "C1 --check before: the table is missing",
  "C2 install: one transaction; every column, constraint and index as the manifest says",
  "C3 every existing table, column, constraint, index and row is unchanged",
  "C4 re-run: nothing changes",
  "C5 drift is caught: a missing index, a changed partial predicate, an extra column, a missing constraint, a changed type",
  "C6 after the drift is undone: exactly as expected, and linkage is ready",
]);
expectChecks(S.D, [
  "D1 an import applied while linkage was off is linked from its recorded lead, to the recruitment it created",
  "D2 the admin's explicit 'without the lead' choice is respected",
  "D3 incomplete evidence (the lead deleted since) is reported, never guessed",
  "D4 a second backfill changes nothing",
  "D5 an applied import's result cannot be altered to fake evidence (the import guard)",
]);
expectChecks(S.E, [
  "E1 the system proposes only with the same organisation ID and the same notice number",
  "E2 a proposal is written once; repeats and two proposers at once add nothing",
  "E3 a rejection needs a reason and stays: the pair is never proposed again",
  "E4 confirming a system proposal makes its origin the admin's, the proposal kept in history",
  "E5 one confirmed outcome per lead: a new confirmation supersedes the old",
  "E6 two confirmations at once leave exactly one confirmed",
  "E7 the database refuses a second confirmed row and a system-confirmed row",
  "E8 a link whose kind does not fit the lead is refused, nothing written",
  "E9 a rejected link can be revived by the admin, as a proposal",
  "E10 no proposal for a lead whose outcome is confirmed",
  "E11 marking a duplicate in the inbox confirms that outcome in the same transaction",
  "E12 a portal check proposes only for the recognised organisation with the job's notice number, once",
]);
expectChecks(S.F, [
  "F1 a new job saved from a lead: confirmed NEW_JOB link with its import, the lead Ready for review",
  "F2 saving the same import again writes nothing more",
  "F3 an update lead saved into its job: confirmed UPDATE_OF",
  "F4 provenance is checked at preview: forged, dismissed and kind-mismatched leads are refused",
  "F5 a lead dismissed between preview and apply: refused until the admin decides; the choice is recorded",
  "F6 a lead deleted between preview and apply: refused, nothing saved",
  "F7 a lead id sent with the apply is never read",
  "F8 a link that fails inside the save rolls the whole save back",
  "F9 the inbox and the job's Updates needed show the outcome",
]);
expectChecks(S.G, [
  "G1 the old import-job cleanup runs with links present",
  "G2 deleting a lead removes its links",
  "G3 a linked job cannot be deleted silently; an unlinked plain job still can",
  "G4 discarding a lead-opened preview works and links nothing",
]);
expectChecks(S.H, [
  "H1 switched off: the CMS as before; no link written or read",
  "H2 the table and its history are kept, untouched",
]);
expectChecks(S.I, [
  "I1 a conflicting table makes the install fail as a whole: no index or constraint is half-made",
]);

const PREPARED = `TEST RECORD D2 Lead Links 2099 — summary prepared by ChatGPT
Last date to apply online: 09.02.2099
Pay Scale: ₹35,400–₹1,12,400
Age Limit: 18–35 years
Application Fee: General/OBC ₹600, SC/ST/PwBD ₹100`;

(async () => {
  const { pg, adminId } = await boot();
  const service = await import("@/lib/cms/importer/service");
  const repo = await import("@/lib/cms/importer/repository");
  const { setImporterEnabled } = await import("@/lib/cms/importer/switch");
  const links = await import("@/lib/cms/discovery/links");
  const migration = await import("@/lib/cms/discovery/links-migration");
  const { listLeads, reviewLead } = await import("@/lib/cms/discovery/repository");
  const { purgeOldJobs } = await import("@/lib/cms/importer/jobs");
  const { LeadCard } = await import("@/app/admin/cms/discovery/LeadCard");
  const { updatesForJob } = await import("@/lib/cms/discovery/updates");
  await setImporterEnabled(true);

  const noAi = (async () => { throw new Error("no AI in this test"); }) as unknown as typeof fetch;
  let year = 3100;
  const newJob = () => ({ mode: "NEW" as const, newJob: { organizationId: `d2-${year}`, organizationName: "Test D2 Commission", recruitmentYear: year++, title: "TEST RECORD D2", govType: "State Govt" } });
  const research = { declaredKind: "RESEARCH", method: "paste", text: PREPARED, prepared: true };
  const preview = async (args: Record<string, unknown>) => {
    const p = await service.previewImport({ adminId, apiKey: undefined, fetchFn: noAi, fetchSourceFn: async () => ({ ok: false as const, error: "no network" }), sources: [research], ...args } as never);
    return { importId: p.importId, proposal: p.proposal as unknown as { items: Array<{ id: string; defaultTicked: boolean }>; meta: Record<string, unknown> } };
  };
  const apply = (p: { importId: string; proposal: { items: Array<{ id: string; defaultTicked: boolean }> } }, extra: Record<string, unknown> = {}) =>
    service.applyImportFlow({ importId: p.importId, adminId, selected: p.proposal.items.filter((i) => i.defaultTicked).map((i) => i.id), confirmReplaceVerified: false, override: null, ...extra } as never);
  const attempt = async <T>(f: () => Promise<T>) => { try { return { ok: true as const, v: await f() }; } catch (e) { return { ok: false as const, e: e as Error & { code?: string; status?: number } }; } };
  let n = 0;
  const lead = async (kind: "NEW" | "UPDATE", title: string, over: { status?: string } = {}) => (await pg.query<{ id: string }>(
    "INSERT INTO discovery_leads (lead_key, kind, title, match_kind, status) VALUES ($1, $2, $3, 'NONE', $4) RETURNING id", [`d2:${n++}`, kind, title, over.status ?? "NEW"])).rows[0].id;
  const job = async (slug: string, org: string, title: string, notice: string | null) => (await pg.query<{ id: string }>(
    "INSERT INTO recruitments (slug, organization_id, organization_name, title_text, identity) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    [slug, org, org.toUpperCase(), title, JSON.stringify({ title: { value: title }, notificationNumber: { value: notice }, recruitmentYear: 2026 })])).rows[0].id;
  const importRow = async (id: string) => (await pg.query<{ status: string; recruitment_id: string | null; proposal: { meta: Record<string, unknown> } }>("SELECT status, recruitment_id, proposal FROM recruitment_imports WHERE import_id = $1", [id])).rows[0];
  const leadRow = async (id: string) => (await pg.query<{ status: string }>("SELECT status FROM discovery_leads WHERE id = $1", [id])).rows[0];
  const linkRows = async (leadId: string) => (await pg.query<{ id: string; state: string; origin: string; link_kind: string; recruitment_id: string; import_id: string | null; history: Array<Record<string, unknown>> }>(
    "SELECT * FROM discovery_lead_links WHERE lead_id = $1 ORDER BY created_at, id", [leadId])).rows;
  const skipped = async (importId: string) => (await pg.query("SELECT 1 FROM recruitment_audit_events WHERE event_type = 'LEAD_LINK_SKIPPED' AND metadata->>'importId' = $1", [importId])).rows.length;
  const tableExists = async () => (await pg.query("SELECT to_regclass('public.discovery_lead_links') AS t")).rows[0] as { t: string | null };
  const recruitmentCount = async () => Number((await pg.query<{ n: string }>("SELECT count(*) AS n FROM recruitments")).rows[0].n);
  const on = () => { process.env.DISCOVERY_LINKS = "on"; links.resetLinkageCheck(); };
  const off = () => { delete process.env.DISCOVERY_LINKS; links.resetLinkageCheck(); };

  // ── A ──
  section(S.A);
  off();
  const leadA = await lead("NEW", "TEST D2 Commission Recruitment 2099 – Apply Online");
  const pA = await preview({ ...newJob(), leadId: leadA });
  const aSaved = await apply(pA);
  const aImp = await importRow(pA.importId);
  check("A1 linkage is off; a lead-opened import saves as before, its checked lead recorded on the import only",
    (await links.linkage()).state === "OFF" && !!aSaved.recruitmentId && aImp.status === "APPLIED" && aImp.proposal.meta.leadId === leadA
    && (aImp.proposal.meta.lead as { linkKind?: string })?.linkKind === "NEW_JOB" && (await leadRow(leadA)).status === "NEW" && (await tableExists()).t === null, aImp.proposal.meta);
  const pForged = await preview({ ...newJob(), leadId: "00000000-0000-4000-8000-000000000000" });
  check("A2 a forged lead id is ignored, not recorded, and nothing is refused", !("leadId" in pForged.proposal.meta), pForged.proposal.meta);
  const leadsOff = await listLeads();
  check("A3 the inbox reads leads with no link query (the table is absent)", leadsOff.length > 0 && leadsOff.every((l) => l.linkage === "OFF" && l.links === undefined));
  // Made while off, saved later: one to backfill (pA2), one for the unavailable table (pB).
  const leadA2 = await lead("NEW", "TEST D2 Second Recruitment 2099");
  const pA2 = await preview({ ...newJob(), leadId: leadA2 });
  const leadB = await lead("NEW", "TEST D2 Third Recruitment 2099");
  const pB = await preview({ ...newJob(), leadId: leadB });
  const pPlain = await preview({ ...newJob() });
  const aSaved2 = await apply(pA2);

  // ── B ──
  section(S.B);
  on();
  const lkB = await links.linkage();
  check("B1 switched on without the table: unavailable, the missing table said", lkB.state === "UNAVAILABLE" && "problems" in lkB && /discovery_lead_links is missing/.test(lkB.problems.join(" ")), lkB);
  const before = await recruitmentCount();
  const b2 = await attempt(() => apply(pB));
  check("B2 a lead-opened save is refused, nothing saved, until the admin decides",
    !b2.ok && b2.e.code === "LEAD_LINK_UNAVAILABLE" && /Save it without recording the lead/.test(b2.e.message) && (await importRow(pB.importId)).status === "PREVIEWED" && (await recruitmentCount()) === before, b2);
  const b3 = await attempt(() => apply(pB, { withoutLeadLink: { reason: "short" } }));
  check("B3 a too-short reason is refused too", !b3.ok && b3.e.code === "LEAD_LINK_UNAVAILABLE" && (await importRow(pB.importId)).status === "PREVIEWED");
  const b4 = await apply(pB, { withoutLeadLink: { reason: "links table not installed yet; saving the notice today" } });
  check("B4 the admin's explicit choice saves without the lead, recorded on the job",
    !!b4.recruitmentId && (await importRow(pB.importId)).status === "APPLIED" && (await skipped(pB.importId)) === 1, b4);
  const b5 = await attempt(() => apply(pPlain));
  check("B5 an import not opened from a lead is unaffected", b5.ok && !!b5.v.recruitmentId, b5);

  // ── C ──
  section(S.C);
  const snapshot = async () => JSON.stringify({
    cols: (await pg.query("SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> 'discovery_lead_links' ORDER BY 1, 2")).rows,
    cons: (await pg.query("SELECT conrelid::regclass::text AS t, conname, pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND conrelid <> COALESCE(to_regclass('public.discovery_lead_links'), 0::regclass) ORDER BY 1, 2")).rows,
    idx: (await pg.query("SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename <> 'discovery_lead_links' ORDER BY 1, 2")).rows,
    rows: (await pg.query("SELECT (SELECT count(*) FROM recruitments) r, (SELECT count(*) FROM recruitment_imports) i, (SELECT count(*) FROM discovery_leads) l, (SELECT count(*) FROM recruitment_audit_events) e")).rows,
  });
  const c1 = await migration.linksSchemaProblems();
  check("C1 --check before: the table is missing", c1.length === 1 && /table discovery_lead_links is missing/.test(c1[0]), c1);
  const snapBefore = await snapshot();
  const installed = await migration.installLinks();
  check("C2 install: one transaction; every column, constraint and index as the manifest says", installed.problems.length === 0 && installed.statements === 4, installed);
  check("C3 every existing table, column, constraint, index and row is unchanged", (await snapshot()) === snapBefore);
  const again = await migration.installLinks();
  check("C4 re-run: nothing changes", again.problems.length === 0 && (await snapshot()) === snapBefore && Number((await pg.query<{ n: string }>("SELECT count(*) AS n FROM discovery_lead_links")).rows[0].n) === 0, again);
  const drift: string[][] = [];
  await pg.query("DROP INDEX uq_lead_links_confirmed"); drift.push(await migration.linksSchemaProblems());
  await pg.query("CREATE UNIQUE INDEX uq_lead_links_confirmed ON discovery_lead_links(lead_id) WHERE state = 'PROPOSED'"); drift.push(await migration.linksSchemaProblems());
  await pg.query("DROP INDEX uq_lead_links_confirmed"); await pg.query("CREATE UNIQUE INDEX uq_lead_links_confirmed ON discovery_lead_links(lead_id) WHERE state = 'CONFIRMED'");
  await pg.query("ALTER TABLE discovery_lead_links ADD COLUMN extra TEXT"); drift.push(await migration.linksSchemaProblems()); await pg.query("ALTER TABLE discovery_lead_links DROP COLUMN extra");
  await pg.query("ALTER TABLE discovery_lead_links DROP CONSTRAINT lead_links_system_never_confirms"); drift.push(await migration.linksSchemaProblems());
  await pg.query("ALTER TABLE discovery_lead_links ADD CONSTRAINT lead_links_system_never_confirms CHECK (origin <> 'SYSTEM_MATCH' OR state IN ('PROPOSED', 'REJECTED', 'SUPERSEDED'))");
  await pg.query("ALTER TABLE discovery_lead_links ALTER COLUMN reason TYPE VARCHAR(50)"); drift.push(await migration.linksSchemaProblems()); await pg.query("ALTER TABLE discovery_lead_links ALTER COLUMN reason TYPE TEXT");
  check("C5 drift is caught: a missing index, a changed partial predicate, an extra column, a missing constraint, a changed type",
    /index uq_lead_links_confirmed is missing/.test(drift[0].join()) && /index uq_lead_links_confirmed differs/.test(drift[1].join()) && /unexpected column extra/.test(drift[2].join())
    && /constraint lead_links_system_never_confirms is missing/.test(drift[3].join()) && /column reason is character varying, expected text/.test(drift[4].join()), drift);
  links.resetLinkageCheck();
  const c6 = await migration.linksSchemaProblems();
  check("C6 after the drift is undone: exactly as expected, and linkage is ready", c6.length === 0 && (await links.linkage()).state === "READY", c6);

  // ── D ──
  section(S.D);
  // A lead whose import was applied while off, then deleted before activation: evidence incomplete.
  off();
  const leadGone = await lead("NEW", "TEST D2 Gone Recruitment 2099");
  const pGone = await preview({ ...newJob(), leadId: leadGone });
  await apply(pGone);
  await pg.query("DELETE FROM discovery_leads WHERE id = $1", [leadGone]);
  on();
  const bf1 = await links.backfillLinks();
  const aLinks = await linkRows(leadA), a2Links = await linkRows(leadA2);
  check("D1 an import applied while linkage was off is linked from its recorded lead, to the recruitment it created",
    aLinks.length === 1 && aLinks[0].state === "CONFIRMED" && aLinks[0].origin === "IMPORT_APPLIED" && aLinks[0].link_kind === "NEW_JOB" && aLinks[0].recruitment_id === aSaved.recruitmentId && aLinks[0].import_id === pA.importId
    && a2Links.length === 1 && a2Links[0].recruitment_id === aSaved2.recruitmentId && (await leadRow(leadA)).status === "READY_FOR_REVIEW", { bf1, aLinks });
  check("D2 the admin's explicit 'without the lead' choice is respected", (await linkRows(leadB)).length === 0 && !bf1.skipped.some((s) => s.importId === pB.importId), bf1);
  check("D3 incomplete evidence (the lead deleted since) is reported, never guessed",
    bf1.skipped.some((s) => s.importId === pGone.importId && /lead is not there/.test(s.why)) && bf1.linked === 2, bf1);
  const bf2 = await links.backfillLinks();
  check("D4 a second backfill changes nothing", bf2.linked === 0 && bf2.alreadyLinked === 2 && (await linkRows(leadA)).length === 1, bf2);
  const forge = await attempt(() => pg.query("UPDATE recruitment_imports SET result = jsonb_set(result, '{recruitmentId}', '\"00000000-0000-4000-8000-000000000000\"') WHERE import_id = $1", [pA2.importId]));
  check("D5 an applied import's result cannot be altered to fake evidence (the import guard)", !forge.ok, forge.ok ? "the update went through" : forge.e.message);

  // ── E ──
  section(S.E);
  const jobX = await job("d2-x-2026", "ssc", "SSC CGL 2026 Notification", "05/2026");
  const jobY = await job("d2-y-2026", "ssc", "SSC CHSL 2026 Notification", "06/2026");
  const leadE = await lead("NEW", "SSC CGL 2026 Online Form");
  const weak = await links.proposeSystemLink({ leadId: leadE, leadKind: "NEW", recruitmentId: jobX, evidence: { sameOrganisationId: true, sameNotice: false }, reason: "test" });
  const weak2 = await links.proposeSystemLink({ leadId: leadE, leadKind: "NEW", recruitmentId: jobX, evidence: { sameOrganisationId: false, sameNotice: true }, reason: "test" });
  check("E1 the system proposes only with the same organisation ID and the same notice number", !weak && !weak2 && (await linkRows(leadE)).length === 0);
  const p1 = await links.proposeSystemLink({ leadId: leadE, leadKind: "NEW", recruitmentId: jobX, evidence: { sameOrganisationId: true, sameNotice: true }, reason: "portal check" });
  const p2 = await links.proposeSystemLink({ leadId: leadE, leadKind: "NEW", recruitmentId: jobX, evidence: { sameOrganisationId: true, sameNotice: true }, reason: "portal check" });
  const both = await Promise.all([1, 2].map(() => links.proposeSystemLink({ leadId: leadE, leadKind: "NEW", recruitmentId: jobY, evidence: { sameOrganisationId: true, sameNotice: true }, reason: "two at once" })));
  const eRows = await linkRows(leadE);
  check("E2 a proposal is written once; repeats and two proposers at once add nothing",
    p1 && !p2 && both.filter(Boolean).length === 1 && eRows.length === 2 && eRows.every((r) => r.state === "PROPOSED" && r.origin === "SYSTEM_MATCH" && r.link_kind === "DUPLICATE_OF"), { both, eRows });
  const linkX = eRows.find((r) => r.recruitment_id === jobX)!, linkY = eRows.find((r) => r.recruitment_id === jobY)!;
  const noReason = await attempt(() => links.decideLink({ leadId: leadE, linkId: linkY.id, adminId, action: "REJECT_LINK", reason: "" }));
  await links.decideLink({ leadId: leadE, linkId: linkY.id, adminId, action: "REJECT_LINK", reason: "CHSL is another exam" });
  const again2 = await links.proposeSystemLink({ leadId: leadE, leadKind: "NEW", recruitmentId: jobY, evidence: { sameOrganisationId: true, sameNotice: true }, reason: "run again" });
  check("E3 a rejection needs a reason and stays: the pair is never proposed again",
    !noReason.ok && !again2 && (await linkRows(leadE)).find((r) => r.id === linkY.id)?.state === "REJECTED" && (await linkRows(leadE)).length === 2);
  await links.decideLink({ leadId: leadE, linkId: linkX.id, adminId, action: "CONFIRM_LINK" });
  const xNow = (await linkRows(leadE)).find((r) => r.id === linkX.id)!;
  check("E4 confirming a system proposal makes its origin the admin's, the proposal kept in history",
    xNow.state === "CONFIRMED" && xNow.origin === "ADMIN_CHOICE" && xNow.history[0]?.origin === "SYSTEM_MATCH" && xNow.history.at(-1)?.fromOrigin === "SYSTEM_MATCH" && xNow.history.at(-1)?.to === "CONFIRMED", xNow.history);
  await links.decideLink({ leadId: leadE, linkId: linkY.id, adminId, action: "REVIVE_LINK" });
  const revived = (await linkRows(leadE)).find((r) => r.id === linkY.id)!;
  await links.decideLink({ leadId: leadE, linkId: linkY.id, adminId, action: "CONFIRM_LINK" });
  const eAfter = await linkRows(leadE);
  check("E5 one confirmed outcome per lead: a new confirmation supersedes the old",
    eAfter.filter((r) => r.state === "CONFIRMED").length === 1 && eAfter.find((r) => r.id === linkY.id)?.state === "CONFIRMED" && eAfter.find((r) => r.id === linkX.id)?.state === "SUPERSEDED", eAfter.map((r) => r.state));
  check("E9 a rejected link can be revived by the admin, as a proposal", revived.state === "PROPOSED" && revived.origin === "ADMIN_CHOICE");
  // Two confirmations at once on one lead.
  const leadC = await lead("NEW", "SSC Two Jobs 2026");
  for (const j of [jobX, jobY]) await links.proposeSystemLink({ leadId: leadC, leadKind: "NEW", recruitmentId: j, evidence: { sameOrganisationId: true, sameNotice: true }, reason: "t" });
  const cRows = await linkRows(leadC);
  await Promise.all(cRows.map((r) => attempt(() => links.decideLink({ leadId: leadC, linkId: r.id, adminId, action: "CONFIRM_LINK" }))));
  check("E6 two confirmations at once leave exactly one confirmed", (await linkRows(leadC)).filter((r) => r.state === "CONFIRMED").length === 1, (await linkRows(leadC)).map((r) => r.state));
  const dupConfirmed = await attempt(() => pg.query("UPDATE discovery_lead_links SET state = 'CONFIRMED', decided_by = $2 WHERE lead_id = $1 AND state <> 'CONFIRMED'", [leadC, adminId]));
  const leadSys = await lead("NEW", "t");
  const sysConfirmed = await attempt(() => pg.query("INSERT INTO discovery_lead_links (lead_id, recruitment_id, link_kind, state, origin, decided_by) VALUES ($1, $2, 'DUPLICATE_OF', 'CONFIRMED', 'SYSTEM_MATCH', $3)", [leadSys, jobX, adminId]));
  check("E7 the database refuses a second confirmed row and a system-confirmed row",
    !dupConfirmed.ok && /uq_lead_links_confirmed/.test(dupConfirmed.e.message) && !sysConfirmed.ok && /lead_links_system_never_confirms/.test(sysConfirmed.e.message), [dupConfirmed, sysConfirmed]);
  const leadU = await lead("UPDATE", "SSC CGL 2026 Admit Card");
  const mismatch = await attempt(() => pg.query("SELECT 1").then(async () => { const { sql } = await import("@/lib/db"); return sql.transaction(links.confirmByAdminStatements({ leadId: leadU, recruitmentId: jobX, kind: "DUPLICATE_OF", adminId })); }));
  check("E8 a link whose kind does not fit the lead is refused, nothing written", !mismatch.ok && /LEAD_LINK_FAILED/.test(mismatch.e.message) && (await linkRows(leadU)).length === 0, mismatch.ok ? null : mismatch.e.message);
  const settled = await links.proposeSystemLink({ leadId: leadE, leadKind: "NEW", recruitmentId: await job("d2-z-2026", "ssc", "SSC MTS 2026", "07/2026"), evidence: { sameOrganisationId: true, sameNotice: true }, reason: "t" });
  check("E10 no proposal for a lead whose outcome is confirmed", !settled);
  const leadDup = await lead("NEW", "SSC CGL 2026 Apply Online");
  await pg.query("UPDATE discovery_leads SET match_kind = 'POSSIBLE', match_candidates = $2 WHERE id = $1", [leadDup, JSON.stringify([{ id: jobX, title: "SSC CGL 2026 Notification", kind: "POSSIBLE", reason: "t" }])]);
  await reviewLead({ id: leadDup, adminId, action: "DUPLICATE", recruitmentId: jobX, reason: "same notice" });
  const dupRows = await linkRows(leadDup);
  check("E11 marking a duplicate in the inbox confirms that outcome in the same transaction",
    (await leadRow(leadDup)).status === "DUPLICATE" && dupRows.length === 1 && dupRows[0].state === "CONFIRMED" && dupRows[0].link_kind === "DUPLICATE_OF" && dupRows[0].origin === "ADMIN_CHOICE", dupRows);

  // A portal check (the real collector, a stand-in page): the SSC lead with the job's notice number is proposed; a lead
  // whose organisation is not recognised, with the same number, is not; running again adds nothing.
  const { collectLeads } = await import("@/lib/cms/discovery/collector");
  const PAGE = `<html><body><ul>
    <li><a href="https://p.example/ssc-cgl-ext">SSC CGL 2026 Last Date Extended (Advt No. 05/2026)</a></li>
    <li><a href="https://p.example/ja-2026">Junior Assistant Recruitment 2026 Online Form (Advt No. 05/2026)</a></li>
  </ul></body></html>`;
  const portal = { id: "d2-portal", name: "D2 portal (test)", type: "HTML_LINKS" as const, url: "https://p.example/latest", tier: 5 as const, enabled: true };
  const fetchPage = async (u: string) => (u.endsWith("/robots.txt") ? { ok: false as const, error: "404" } : { ok: true as const, finalUrl: u, contentType: "text/html", bytes: Buffer.from(PAGE) });
  const run1 = await collectLeads({ sources: [portal], fetchSourceFn: fetchPage, sleep: async () => {} });
  const run2 = await collectLeads({ sources: [portal], fetchSourceFn: fetchPage, sleep: async () => {} });
  const sscLead = run1.leads.find((l) => /SSC CGL 2026 Last Date Extended/.test(l.title)), jaLead = run1.leads.find((l) => /Junior Assistant/.test(l.title));
  const sscLinks = sscLead ? await linkRows(sscLead.id) : [], jaLinks = jaLead ? await linkRows(jaLead.id) : [];
  check("E12 a portal check proposes only for the recognised organisation with the job's notice number, once",
    !!sscLead && sscLinks.length === 1 && sscLinks[0].state === "PROPOSED" && sscLinks[0].origin === "SYSTEM_MATCH" && sscLinks[0].recruitment_id === jobX && sscLinks[0].link_kind === "UPDATE_OF"
    && !!jaLead && jaLinks.length === 0 && run2.leads.every((l) => !l.created) && (await linkRows(sscLead.id)).length === 1,
    { run1: run1.leads.map((l) => [l.title, l.match]), sscLinks, jaLinks });

  // ── F ──
  section(S.F);
  const leadF = await lead("NEW", "TEST D2 Commission Recruitment 3000");
  const pF = await preview({ ...newJob(), leadId: leadF });
  const fSaved = await apply(pF);
  const fRows = await linkRows(leadF);
  check("F1 a new job saved from a lead: confirmed NEW_JOB link with its import, the lead Ready for review",
    fRows.length === 1 && fRows[0].state === "CONFIRMED" && fRows[0].link_kind === "NEW_JOB" && fRows[0].origin === "IMPORT_APPLIED" && fRows[0].import_id === pF.importId
    && fRows[0].recruitment_id === fSaved.recruitmentId && (await leadRow(leadF)).status === "READY_FOR_REVIEW", fRows);
  const fAgain = await apply(pF);
  check("F2 saving the same import again writes nothing more", (fAgain as { replayed?: boolean }).replayed === true && (await linkRows(leadF)).length === 1 && (await linkRows(leadF))[0].history.length === 1);
  const leadUp = await lead("UPDATE", "TEST D2 Commission 3000 Admit Card");
  const pU = await preview({ mode: "EXISTING", recruitmentId: fSaved.recruitmentId, leadId: leadUp });
  await apply(pU);
  const uRows = await linkRows(leadUp);
  check("F3 an update lead saved into its job: confirmed UPDATE_OF", uRows.length === 1 && uRows[0].link_kind === "UPDATE_OF" && uRows[0].state === "CONFIRMED" && uRows[0].recruitment_id === fSaved.recruitmentId, uRows);
  const forged = await attempt(() => preview({ ...newJob(), leadId: "00000000-0000-4000-8000-000000000000" }));
  const dismissedLead = await lead("NEW", "TEST D2 Dismissed 3000", { status: "DISMISSED" });
  const dismissed = await attempt(() => preview({ ...newJob(), leadId: dismissedLead }));
  const updateAsNew = await attempt(() => preview({ ...newJob(), leadId: leadUp }));
  check("F4 provenance is checked at preview: forged, dismissed and kind-mismatched leads are refused",
    !forged.ok && forged.e.status === 409 && !dismissed.ok && /dismissed/.test(dismissed.e.message) && !updateAsNew.ok && /never made a new job/.test(updateAsNew.e.message), [forged, dismissed, updateAsNew].map((x) => (x.ok ? "ok" : x.e.message)));
  const leadLate = await lead("NEW", "TEST D2 Late Dismissal 3000");
  const pLate = await preview({ ...newJob(), leadId: leadLate });
  await reviewLead({ id: leadLate, adminId, action: "DISMISS", reason: "not a job" });
  const countBefore = await recruitmentCount();
  const late = await attempt(() => apply(pLate));
  const lateSaved = await apply(pLate, { withoutLeadLink: { reason: "the lead was dismissed by mistake; keeping the job" } });
  check("F5 a lead dismissed between preview and apply: refused until the admin decides; the choice is recorded",
    !late.ok && late.e.code === "LEAD_INVALID" && countBefore + 1 === (await recruitmentCount()) && !!lateSaved.recruitmentId && (await skipped(pLate.importId)) === 1 && (await linkRows(leadLate)).length === 0, late.ok ? null : late.e.message);
  const leadDel = await lead("NEW", "TEST D2 Deleted 3000");
  const pDel = await preview({ ...newJob(), leadId: leadDel });
  await pg.query("DELETE FROM discovery_leads WHERE id = $1", [leadDel]);
  const del = await attempt(() => apply(pDel));
  check("F6 a lead deleted between preview and apply: refused, nothing saved", !del.ok && del.e.code === "LEAD_INVALID" && (await importRow(pDel.importId)).status === "PREVIEWED");
  const route = readFileSync(join(process.cwd(), "src/app/api/admin/cms/import/[importId]/apply/route.ts"), "utf8");
  check("F7 a lead id sent with the apply is never read", !/leadId/.test(route) && /withoutLeadLink/.test(route));
  // The lead vanishes after the checks, inside the save: the link statement fails and the whole save is undone.
  const leadRace = await lead("NEW", "TEST D2 Race 3000");
  const pRace = await preview({ ...newJob(), leadId: leadRace });
  const imp = await service.getImport(pRace.importId);
  const raceCount = await recruitmentCount();
  const race = await attempt(() => repo.applyImport({ importId: pRace.importId, adminId, selected: pRace.proposal.items.filter((i) => i.defaultTicked).map((i) => i.id), override: null,
    payload: { record: {}, revisions: [], claims: [], supersessions: [] }, leadLink: { link: { leadId: "00000000-0000-4000-8000-000000000000", kind: "NEW_JOB" } } }));
  check("F8 a link that fails inside the save rolls the whole save back",
    !race.ok && !!imp && (await importRow(pRace.importId)).status === "PREVIEWED" && (await recruitmentCount()) === raceCount, race.ok ? "saved" : race.e.message);
  const leadsNow = await listLeads();
  const fLead = leadsNow.find((l) => l.id === leadF)!, uLead = leadsNow.find((l) => l.id === leadUp)!;
  const html = renderToStaticMarkup(React.createElement(LeadCard, { lead: fLead, onAction: () => {} }));
  const eHtml = renderToStaticMarkup(React.createElement(LeadCard, { lead: leadsNow.find((l) => l.id === leadE)!, onAction: () => {} }));
  const panel = await updatesForJob(fSaved.recruitmentId);
  check("F9 the inbox and the job's Updates needed show the outcome",
    fLead.linkage === "READY" && /data-lead-link="CONFIRMED"/.test(html) && /Became this new job/.test(html) && /saved from Smart intake/.test(html)
    && /data-lead-links-closed/.test(eHtml) && /never proposed again/.test(eHtml) && !!panel && panel.matched.some((l) => l.id === uLead.id), { matched: panel?.matched.map((l) => l.id) });

  // ── G ──
  section(S.G);
  const purge = await attempt(() => purgeOldJobs());
  check("G1 the old import-job cleanup runs with links present", purge.ok, purge.ok ? purge.v : purge.e.message);
  const leadG = await lead("NEW", "TEST D2 Delete Me");
  await links.proposeSystemLink({ leadId: leadG, leadKind: "NEW", recruitmentId: jobX, evidence: { sameOrganisationId: true, sameNotice: true }, reason: "t" });
  await pg.query("DELETE FROM discovery_leads WHERE id = $1", [leadG]);
  check("G2 deleting a lead removes its links", (await linkRows(leadG)).length === 0);
  const delLinked = await attempt(() => pg.query("DELETE FROM recruitments WHERE id = $1", [jobX]));
  const plain = await job("d2-plain-2026", "ssc", "SSC Plain 2026", null);
  const delPlain = await attempt(() => pg.query("DELETE FROM recruitments WHERE id = $1", [plain]));
  check("G3 a linked job cannot be deleted silently; an unlinked plain job still can",
    !delLinked.ok && /lead_links_recruitment_fk/.test(delLinked.e.message) && delPlain.ok, delLinked.ok ? "deleted" : delLinked.e.message);
  const leadDisc = await lead("NEW", "TEST D2 Discard 3000");
  const pDisc = await preview({ ...newJob(), leadId: leadDisc });
  const discarded = await service.discardImport(pDisc.importId);
  check("G4 discarding a lead-opened preview works and links nothing", discarded && (await importRow(pDisc.importId)).status === "DISCARDED" && (await linkRows(leadDisc)).length === 0);

  // ── H ──
  section(S.H);
  const linksBefore = (await pg.query("SELECT id, state, history FROM discovery_lead_links ORDER BY id")).rows;
  off();
  const leadH = await lead("NEW", "TEST D2 After Rollback 3000");
  const pH = await preview({ ...newJob(), leadId: leadH });
  const hSaved = await apply(pH);
  const hLeads = await listLeads();
  check("H1 switched off: the CMS as before; no link written or read",
    (await links.linkage()).state === "OFF" && !!hSaved.recruitmentId && (await linkRows(leadH)).length === 0 && hLeads.every((l) => l.links === undefined && l.linkage === "OFF") && (await leadRow(leadH)).status === "NEW");
  const linksAfter = (await pg.query("SELECT id, state, history FROM discovery_lead_links ORDER BY id")).rows;
  check("H2 the table and its history are kept, untouched", JSON.stringify(linksAfter) === JSON.stringify(linksBefore) && linksAfter.length > 0 && (await migration.linksSchemaProblems()).length === 0);

  // ── I ──
  section(S.I);
  const second = await boot();
  await second.pg.query("CREATE TABLE discovery_lead_links (id UUID PRIMARY KEY)");
  const failed = await attempt(() => migration.installLinks());
  const left = (await second.pg.query("SELECT indexname FROM pg_indexes WHERE tablename = 'discovery_lead_links'")).rows.map((r) => (r as { indexname: string }).indexname);
  const cons = (await second.pg.query("SELECT conname FROM pg_constraint WHERE conrelid = 'discovery_lead_links'::regclass")).rows.map((r) => (r as { conname: string }).conname);
  check("I1 a conflicting table makes the install fail as a whole: no index or constraint is half-made",
    !failed.ok && left.length === 1 && left[0] === "discovery_lead_links_pkey" && cons.every((c) => !c.startsWith("lead_links_")), { failed: failed.ok ? "installed" : failed.e.message, left, cons });

  delete process.env.DISCOVERY_LINKS;
  summary();
})().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(1); });
