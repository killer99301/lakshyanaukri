// ═══════════════════════════════════════════════════════════
// D2 follow-up: a long-document reading job opened from a discovery lead keeps
// the lead the server checked, through its finished preview and the save.
//
// Through the real reading-job, preview, apply and link code on the in-memory
// test database, with a stand-in AI that reads nothing (the pasted text is
// prepared, read by code). Linkage off, then the links table installed and
// linkage on. No network, no Neon, no production.
//
// Declared checks (expectChecks): a check that does not run is a failure.
//
//   npx tsx --tsconfig tsconfig.json tests/local-stack/d2-reading-job-links.test.ts
// ═══════════════════════════════════════════════════════════

import { boot, check, expectChecks, section, summary } from "./boot";

const S = { A: "A: linkage off", B: "B: linkage on", C: "C: cancelled, discarded and invalid" };
expectChecks(S.A, [
  "A1 a reading opened from a lead keeps the checked lead; its listing and new job read as before",
  "A2 its finished preview records the lead; the save works as before and links nothing",
  "A3 a forged lead id starts the reading as before, recorded nowhere",
]);
expectChecks(S.B, [
  "B1 a new job read from a long document and saved: confirmed NEW_JOB link to the job it made, the lead Ready for review",
  "B2 an update read into an existing job: confirmed UPDATE_OF; the preview's new job stays empty",
  "B3 a reading made while off and saved after activation is linked by the backfill",
]);
expectChecks(S.C, [
  "C1 a cancelled reading makes no import and no link",
  "C2 a finished reading's preview discarded: no link",
  "C3 forged, dismissed and kind-mismatched leads are refused when the reading starts (linkage on)",
  "C4 a lead dismissed while the document is read: the save is refused until the admin decides; the choice is recorded",
]);

const PREPARED = `TEST RECORD D2 Reading Job 2099 — summary prepared by ChatGPT
Last date to apply online: 09.02.2099
Pay Scale: ₹35,400–₹1,12,400
Age Limit: 18–35 years
Application Fee: General/OBC ₹600, SC/ST/PwBD ₹100
How to apply: Register on the website, fill in the form, pay the fee online
Selection: Written examination and interview
Eligibility: Bachelor's degree in any discipline`;

(async () => {
  const { pg, adminId } = await boot();
  const jobs = await import("@/lib/cms/importer/jobs");
  const service = await import("@/lib/cms/importer/service");
  const { setImporterEnabled } = await import("@/lib/cms/importer/switch");
  const links = await import("@/lib/cms/discovery/links");
  const migration = await import("@/lib/cms/discovery/links-migration");
  const { reviewLead } = await import("@/lib/cms/discovery/repository");
  await setImporterEnabled(true);

  const answer = (data: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  const fetchFn = (async () => answer({})) as unknown as typeof fetch;
  let year = 4100, n = 0;
  const newJob = () => ({ organizationId: `d2r-${year}`, organizationName: "Test D2 Reading Commission", recruitmentYear: year++, title: "TEST RECORD D2 reading", govType: "State Govt" } as never);
  const source = { declaredKind: "RESEARCH" as const, pastedText: PREPARED, prepared: true };
  const lead = async (kind: "NEW" | "UPDATE", title: string, status = "NEW") => (await pg.query<{ id: string }>(
    "INSERT INTO discovery_leads (lead_key, kind, title, match_kind, status) VALUES ($1, $2, $3, 'NONE', $4) RETURNING id", [`d2r:${n++}`, kind, title, status])).rows[0].id;
  const attempt = async <T>(f: () => Promise<T>) => { try { return { ok: true as const, v: await f() }; } catch (e) { return { ok: false as const, e: e as Error & { code?: string; status?: number } }; } };
  const jobRow = async (id: string) => (await pg.query<{ new_job: Record<string, unknown> | null; state: string; import_id: string | null }>("SELECT new_job, state, import_id FROM recruitment_import_jobs WHERE job_id = $1", [id])).rows[0];
  const linkRows = async (leadId: string) => (await pg.query<{ state: string; origin: string; link_kind: string; recruitment_id: string; import_id: string | null }>("SELECT * FROM discovery_lead_links WHERE lead_id = $1", [leadId])).rows;
  const leadStatus = async (id: string) => (await pg.query<{ status: string }>("SELECT status FROM discovery_leads WHERE id = $1", [id])).rows[0].status;
  const on = () => { process.env.DISCOVERY_LINKS = "on"; links.resetLinkageCheck(); };
  const off = () => { delete process.env.DISCOVERY_LINKS; links.resetLinkageCheck(); };

  /** Starts a reading, reads it to its preview, and returns the job and the import. */
  const read = async (o: { mode: "NEW" | "EXISTING"; recruitmentId?: string; leadId?: string | null }) => {
    const { jobId } = await jobs.createReadingJob({ adminId, mode: o.mode, ...(o.mode === "NEW" ? { newJob: newJob() } : { recruitmentId: o.recruitmentId }), sources: [source], leadId: o.leadId ?? null });
    await jobs.startJob({ adminId, jobId, confirm: true });
    let importId: string | null = null;
    for (let i = 0; i < 20 && !importId; i++) {
      const pr = await jobs.stepJob({ adminId, jobId, apiKey: "test-key", fetchFn, retryBackoffMs: [1, 1] });
      if (pr.state === "PAUSED") await jobs.finishJob({ adminId, jobId, apiKey: "test-key", fetchFn, acceptFailed: true });
      importId = (await jobRow(jobId)).import_id;
    }
    if (!importId) throw new Error("the reading did not finish");
    const imp = (await service.getImport(importId))!;
    return { jobId, importId, imp };
  };
  const apply = (r: { importId: string; imp: { proposal: { items: Array<{ id: string; defaultTicked: boolean }> } } }, extra: Record<string, unknown> = {}) =>
    service.applyImportFlow({ importId: r.importId, adminId, selected: r.imp.proposal.items.filter((i) => i.defaultTicked).map((i) => i.id), confirmReplaceVerified: false, override: null, ...extra } as never);
  const meta = (r: { imp: { proposal: unknown } }) => (r.imp.proposal as { meta: Record<string, unknown> }).meta;

  // ── A ──
  section(S.A);
  off();
  const leadA = await lead("NEW", "TEST D2 Reading Recruitment 2099 – Apply Online");
  const { jobId: openJob } = await jobs.createReadingJob({ adminId, mode: "NEW", newJob: newJob(), sources: [source], leadId: leadA });
  const row = await jobRow(openJob);
  const listed = (await jobs.listOpenJobs(adminId)).find((j) => j.jobId === openJob);
  const target = jobs.jobTarget({ ...row, mode: "NEW" } as never);
  check("A1 a reading opened from a lead keeps the checked lead; its listing and new job read as before",
    (row.new_job?._lead as { id?: string })?.id === leadA && listed?.title === "TEST RECORD D2 reading" && target.newJob?.title === "TEST RECORD D2 reading" && !("_lead" in (target.newJob ?? {})), { row, listed });
  await jobs.cancelJob({ adminId, jobId: openJob });
  const rA = await read({ mode: "NEW", leadId: leadA });
  const savedA = await apply(rA);
  check("A2 its finished preview records the lead; the save works as before and links nothing",
    meta(rA).leadId === leadA && !!savedA.recruitmentId && !("_lead" in ((meta(rA).newJob as Record<string, unknown>) ?? {})) && (await leadStatus(leadA)) === "NEW"
    && (await pg.query("SELECT to_regclass('public.discovery_lead_links') AS t")).rows[0].t === null, meta(rA));
  const rForged = await read({ mode: "NEW", leadId: "00000000-0000-4000-8000-000000000000" });
  check("A3 a forged lead id starts the reading as before, recorded nowhere", !("leadId" in meta(rForged)) && (await jobRow(rForged.jobId)).new_job?._lead === undefined);
  // Made while off, saved after activation (B3).
  const leadLate = await lead("NEW", "TEST D2 Reading Late 2099");
  const rLate = await read({ mode: "NEW", leadId: leadLate });
  const savedLate = await apply(rLate);

  // ── B ──
  section(S.B);
  const installed = await migration.installLinks();
  on();
  const leadB = await lead("NEW", "TEST D2 Reading Recruitment 4000");
  const rB = await read({ mode: "NEW", leadId: leadB });
  const savedB = await apply(rB);
  const bLinks = await linkRows(leadB);
  check("B1 a new job read from a long document and saved: confirmed NEW_JOB link to the job it made, the lead Ready for review",
    installed.problems.length === 0 && bLinks.length === 1 && bLinks[0].state === "CONFIRMED" && bLinks[0].link_kind === "NEW_JOB" && bLinks[0].origin === "IMPORT_APPLIED"
    && bLinks[0].import_id === rB.importId && bLinks[0].recruitment_id === savedB.recruitmentId && (await leadStatus(leadB)) === "READY_FOR_REVIEW", bLinks);
  const leadU = await lead("UPDATE", "TEST D2 Reading 4000 Corrigendum");
  const rU = await read({ mode: "EXISTING", recruitmentId: savedB.recruitmentId, leadId: leadU });
  await apply(rU);
  const uLinks = await linkRows(leadU);
  check("B2 an update read into an existing job: confirmed UPDATE_OF; the preview's new job stays empty",
    uLinks.length === 1 && uLinks[0].link_kind === "UPDATE_OF" && uLinks[0].state === "CONFIRMED" && uLinks[0].recruitment_id === savedB.recruitmentId && meta(rU).newJob === null, { uLinks, newJob: meta(rU).newJob });
  const bf = await links.backfillLinks();
  const lateLinks = await linkRows(leadLate);
  check("B3 a reading made while off and saved after activation is linked by the backfill",
    lateLinks.length === 1 && lateLinks[0].state === "CONFIRMED" && lateLinks[0].recruitment_id === savedLate.recruitmentId && lateLinks[0].import_id === rLate.importId, bf);

  // ── C ──
  section(S.C);
  const leadC = await lead("NEW", "TEST D2 Reading Cancel 4000");
  const { jobId: cancelled } = await jobs.createReadingJob({ adminId, mode: "NEW", newJob: newJob(), sources: [source], leadId: leadC });
  await jobs.cancelJob({ adminId, jobId: cancelled });
  check("C1 a cancelled reading makes no import and no link", (await jobRow(cancelled)).state === "CANCELLED" && (await jobRow(cancelled)).import_id === null && (await linkRows(leadC)).length === 0 && (await leadStatus(leadC)) === "NEW");
  const leadD = await lead("NEW", "TEST D2 Reading Discard 4000");
  const rD = await read({ mode: "NEW", leadId: leadD });
  const discarded = await service.discardImport(rD.importId);
  check("C2 a finished reading's preview discarded: no link", discarded && (await linkRows(leadD)).length === 0);
  const forged = await attempt(() => jobs.createReadingJob({ adminId, mode: "NEW", newJob: newJob(), sources: [source], leadId: "00000000-0000-4000-8000-000000000000" }));
  const dismissedLead = await lead("NEW", "TEST D2 Reading Dismissed", "DISMISSED");
  const dismissed = await attempt(() => jobs.createReadingJob({ adminId, mode: "NEW", newJob: newJob(), sources: [source], leadId: dismissedLead }));
  const updateAsNew = await attempt(() => jobs.createReadingJob({ adminId, mode: "NEW", newJob: newJob(), sources: [source], leadId: leadU }));
  check("C3 forged, dismissed and kind-mismatched leads are refused when the reading starts (linkage on)",
    !forged.ok && forged.e.status === 409 && !dismissed.ok && /dismissed/.test(dismissed.e.message) && !updateAsNew.ok && /never made a new job/.test(updateAsNew.e.message),
    [forged, dismissed, updateAsNew].map((x) => (x.ok ? "started" : x.e.message)));
  const leadMid = await lead("NEW", "TEST D2 Reading Mid-way 4000");
  const rMid = await read({ mode: "NEW", leadId: leadMid });
  await reviewLead({ id: leadMid, adminId, action: "DISMISS", reason: "dismissed while reading" });
  const refused = await attempt(() => apply(rMid));
  const kept = await apply(rMid, { withoutLeadLink: { reason: "dismissed by mistake; the notice is real" } });
  const audit = (await pg.query("SELECT 1 FROM recruitment_audit_events WHERE event_type = 'LEAD_LINK_SKIPPED' AND metadata->>'importId' = $1", [rMid.importId])).rows.length;
  check("C4 a lead dismissed while the document is read: the save is refused until the admin decides; the choice is recorded",
    !refused.ok && refused.e.code === "LEAD_INVALID" && !!kept.recruitmentId && audit === 1 && (await linkRows(leadMid)).length === 0, refused.ok ? "saved" : refused.e.message);

  off();
  summary();
})().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(1); });
