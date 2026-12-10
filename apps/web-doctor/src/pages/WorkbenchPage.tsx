import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import * as api from "../api/client";
import type { MedicineHit, Patient, QueueRow, RxLineDraft } from "../api/types";
import { ConflictPanel } from "../components/ConflictPanel";
import { DictationMic } from "../components/DictationMic";
import { PharmaSpotlight } from "../components/PharmaSpotlight";
import { useAuth } from "../lib/auth";
import { cdssBlockingAlerts, evaluateCdss } from "../lib/cdss";
import { localRxForPatient, upsertLocalPatient, upsertLocalRx } from "../lib/ehr";
import { openExternal } from "../lib/desktop";
import * as metrics from "../lib/metrics";
import { printPad } from "../lib/padPrint";
import {
  applyLastUsed,
  loadPrefs,
  rememberLastUsed,
  rememberPhrases,
  rememberRecent,
  toggleFavorite,
} from "../lib/prefs";
import {
  FREQ_OPTIONS,
  formatDurationDays,
  formatFrequency,
  normalizeFrequency,
} from "../lib/frequency";
import {
  ADVICE_PAIRS,
  DAY_CHIPS,
  FOLLOWUP_CHIPS,
  INSTR_CHIPS,
  RX_TEMPLATES,
  addDaysIso,
  templateById,
} from "../lib/rxTemplates";
import { getOrgPublicCached, loadOrgPublic, subscribeOrgPublic } from "../lib/orgControls";
import { useToast } from "../lib/toast";
import { loadVisitFlowPrefs, saveVisitFlowPrefs } from "../lib/visitFlow";
import { buildWhatsAppShareUrl } from "../lib/whatsappShare";
import {
  enqueue,
  flush,
  getStatus,
  isAuthError,
  isNetworkError,
  listConflicts,
} from "../sync/engine";

const ALLERGY_QUICK = ["NKDA", "Penicillin", "Sulfa", "NSAID", "Aspirin"] as const;
const CONDITION_QUICK = ["Pregnancy", "Lactation", "CKD", "Hepatic impairment"] as const;

function newLine(hit?: MedicineHit): RxLineDraft {
  let line: RxLineDraft = {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    medicineId: hit?.medicineId,
    brand: hit?.brand || "",
    generic: hit?.generic || "",
    strength: hit?.strength || "",
    dose: "1",
    frequency: "Once daily",
    durationDays: 5,
    instruction: "After food",
    instructionBn: "খাবারের পরে",
  };
  if (hit?.medicineId) line = applyLastUsed(hit.medicineId, line);
  line = { ...line, frequency: normalizeFrequency(line.frequency) };
  return line;
}

function isTypingTarget(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName || "";
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return true;
  return !!el.isContentEditable;
}

/** Alt+M while focused → click the Mic in the same .field */
function dictationHotkey(e: KeyboardEvent<HTMLElement>) {
  if (!(e.altKey && (e.key === "m" || e.key === "M"))) return;
  const mic = e.currentTarget.closest(".field")?.querySelector<HTMLButtonElement>(".voice-mic");
  if (!mic || mic.disabled) return;
  e.preventDefault();
  mic.click();
}

export function WorkbenchPage() {
  const { session } = useAuth();
  const { toast } = useToast();
  const chamberId = session?.activeChamberId || "";
  const chamber = session?.chambers.find((c) => c.id === chamberId) || session?.chambers[0];

  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [selected, setSelected] = useState<QueueRow | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [complaint, setComplaint] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [advice, setAdvice] = useState("");
  const [adviceBn, setAdviceBn] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [lines, setLines] = useState<RxLineDraft[]>([]);
  const [drugQ, setDrugQ] = useState("");
  const [drugBusy, setDrugBusy] = useState(false);
  const [drugLimit, setDrugLimit] = useState(12);
  const [hits, setHits] = useState<MedicineHit[]>([]);
  const [signing, setSigning] = useState(false);
  const [lastShare, setLastShare] = useState<{ url: string; code?: string; id?: string } | null>(
    null
  );
  const [locale, setLocale] = useState<"en" | "bn">("en");
  const [paper, setPaper] = useState<"a5" | "a4">("a5");
  const [helpOpen, setHelpOpen] = useState(false);
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const [forceCdss, setForceCdss] = useState(false);
  const [prefsTick, setPrefsTick] = useState(0);
  const [orgTick, setOrgTick] = useState(0);
  const [history, setHistory] = useState<ReturnType<typeof localRxForPatient>>([]);
  const [labs, setLabs] = useState<api.LabObservation[]>([]);
  const [labName, setLabName] = useState("");
  const [labValue, setLabValue] = useState("");
  const [labUnit, setLabUnit] = useState("");
  const [labBusy, setLabBusy] = useState(false);
  const [visitPrefs, setVisitPrefs] = useState(() => loadVisitFlowPrefs());
  const selectGenRef = useRef(0);

  const cdssAll = useMemo(() => evaluateCdss(patient, lines), [patient, lines]);
  const alerts = useMemo(() => cdssBlockingAlerts(patient, lines), [patient, lines]);
  const prefs = useMemo(() => loadPrefs(), [prefsTick]);

  const refreshQueue = useCallback(async (): Promise<QueueRow[]> => {
    if (!chamberId) {
      setQueue([]);
      return [];
    }
    try {
      const rows = await api.listQueue(chamberId);
      setQueue(rows);
      return rows;
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Queue load failed", "err");
      return [];
    }
  }, [chamberId, toast]);

  useEffect(() => {
    void refreshQueue();
  }, [refreshQueue]);

  // Quiet queue refresh while workbench stays open (no layout change).
  useEffect(() => {
    if (!chamberId) return;
    const t = window.setInterval(() => {
      void refreshQueue();
    }, 20_000);
    return () => window.clearInterval(t);
  }, [chamberId, refreshQueue]);

  useEffect(() => {
    void loadOrgPublic().then(() => setOrgTick((n) => n + 1));
    return subscribeOrgPublic(() => setOrgTick((n) => n + 1));
  }, []);

  useEffect(() => {
    if (chamber?.paperDefault === "a4" || chamber?.paperDefault === "a5") {
      setPaper(chamber.paperDefault);
    }
  }, [chamber?.paperDefault]);

  useEffect(() => {
    setDrugLimit(12);
  }, [drugQ]);

  useEffect(() => {
    if (!drugQ.trim()) {
      setHits([]);
      setDrugBusy(false);
      return;
    }
    if (!getOrgPublicCached().features.medicineSearch) {
      setHits([]);
      setDrugBusy(false);
      return;
    }
    let cancelled = false;
    setDrugBusy(true);
    const t = window.setTimeout(() => {
      api
        .searchMedicines(drugQ.trim(), drugLimit)
        .then((rows) => {
          if (cancelled) return;
          setHits(rows);
        })
        .catch((err) => {
          if (cancelled) return;
          setHits([]);
          const msg = err instanceof Error ? err.message : "Medicine search failed";
          toast(
            /locked by Super Admin/i.test(msg)
              ? "Medicine search is locked by Super Admin"
              : msg,
            "err"
          );
        })
        .finally(() => {
          if (!cancelled) setDrugBusy(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [drugQ, drugLimit, toast]);

  async function applyAllergies(next: string[]) {
    if (!patient) return;
    const cleaned = next.map((a) => a.trim()).filter(Boolean);
    const unique = [...new Set(cleaned)];
    try {
      const updated = await api.updatePatient(patient.id, { allergies: unique });
      if (updated) {
        setPatient(updated);
        upsertLocalPatient(updated);
        toast(
          unique.length === 0
            ? "Allergies cleared"
            : unique.includes("NKDA")
              ? "Marked NKDA"
              : `Allergies: ${unique.join(", ")}`,
          "ok"
        );
      }
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Could not save allergies", "err");
    }
  }

  function toggleAllergyChip(label: string) {
    if (!patient) return;
    const cur = [...(patient.allergies || [])];
    if (label === "NKDA") {
      void applyAllergies(["NKDA"]);
      return;
    }
    const withoutNkda = cur.filter((a) => a.toUpperCase() !== "NKDA");
    const idx = withoutNkda.findIndex((a) => a.toLowerCase() === label.toLowerCase());
    if (idx >= 0) withoutNkda.splice(idx, 1);
    else withoutNkda.push(label);
    void applyAllergies(withoutNkda);
  }

  async function applyConditions(next: string[]) {
    if (!patient) return;
    const cleaned = next.map((a) => a.trim()).filter(Boolean);
    const unique = [...new Set(cleaned)];
    try {
      const updated = await api.updatePatient(patient.id, { conditions: unique });
      if (updated) {
        setPatient(updated);
        upsertLocalPatient(updated);
        toast(unique.length ? `Flags: ${unique.join(", ")}` : "Clinical flags cleared", "ok");
      }
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Could not save flags", "err");
    }
  }

  function toggleConditionChip(label: string) {
    if (!patient) return;
    const cur = [...(patient.conditions || [])];
    const idx = cur.findIndex((a) => a.toLowerCase() === label.toLowerCase());
    if (idx >= 0) cur.splice(idx, 1);
    else cur.push(label);
    void applyConditions(cur);
  }

  async function refreshLabs(patientId: string) {
    try {
      setLabs(await api.listPatientLabs(patientId));
    } catch {
      setLabs([]);
    }
  }

  async function addLabRow() {
    if (!patient) return;
    if (!labName.trim() || !labValue.trim()) {
      toast("Lab name and value required", "err");
      return;
    }
    setLabBusy(true);
    try {
      const row = await api.createPatientLab(patient.id, {
        name: labName.trim(),
        value: labValue.trim(),
        unit: labUnit.trim() || undefined,
      });
      setLabs((prev) => [row, ...prev]);
      setLabName("");
      setLabValue("");
      setLabUnit("");
      toast("Lab result attached", "ok");
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Lab save failed", "err");
    } finally {
      setLabBusy(false);
    }
  }

  async function afterSignShareAndNext(share: {
    url: string;
    code?: string;
    id?: string;
    patientPhone?: string | null;
    patientName?: string | null;
  }) {
    const prefsFlow = loadVisitFlowPrefs();
    if (prefsFlow.autoWhatsApp && share.url && getOrgPublicCached().features.share) {
      const wa = buildWhatsAppShareUrl({
        phone: share.patientPhone,
        shareUrl: share.url,
        verifyCode: share.code,
        patientName: share.patientName,
      });
      if (wa) void openExternal(wa);
    }
    if (!prefsFlow.autoNextPatient || !chamberId) return;
    const rows = await refreshQueue();
    const doneId = selected?.id;
    const waiting = rows.filter((r) => {
      const st = String(r.status).toLowerCase();
      return st === "waiting" || st === "called";
    });
    const next =
      waiting.find((r) => r.id !== doneId) ||
      waiting[0] ||
      null;
    if (next) {
      toast(`Next · ${next.patient?.name || "patient"} #${next.serial}`, "ok");
      await selectRow(next);
    }
  }

  async function selectRow(row: QueueRow, idxDelta = 0) {
    const list = queue.length ? queue : [row];
    let target = row;
    if (idxDelta !== 0) {
      const i = list.findIndex((q) => q.id === (selected?.id || row.id));
      const next = list[i + idxDelta];
      if (!next) return;
      target = next;
    }
    const gen = ++selectGenRef.current;
    setSelected(target);
    setPatient(null);
    setLabs([]);
    setLastShare(null);
    setForceCdss(false);
    setComplaint("");
    setDiagnosis("");
    setAdvice("");
    setAdviceBn("");
    setFollowUp("");
    setLines([]);
    setDrugQ("");
    setHits([]);
    try {
      // Always fetch full patient chart — queue payload can be thin / stale for allergies.
      let p: Patient | null = null;
      try {
        p = await api.getPatient(target.patientId);
      } catch (ex) {
        if (gen !== selectGenRef.current) return;
        if (isAuthError(ex)) {
          toast(ex instanceof Error ? ex.message : "Session expired", "err");
          return;
        }
        // Network-only fallback to thin queue embed (no chronicMeds).
        if (isNetworkError(ex) && target.patient) {
          p = target.patient;
          toast("Offline — using queue chart (allergies may be incomplete)", "err");
        } else {
          toast(ex instanceof Error ? ex.message : "Patient load failed", "err");
          return;
        }
      }
      if (gen !== selectGenRef.current) return;
      setPatient(p);
      if (p) {
        upsertLocalPatient(p);
        metrics.startVisit(p.id);
        setHistory(localRxForPatient(p.id));
        void refreshLabs(p.id);
        try {
          const remote = await api.prescriptionsForPatient(p.id);
          if (gen !== selectGenRef.current) return;
          setHistory(remote);
        } catch {
          /* keep local */
        }
      }
      // Promote waiting/called into consult; leave current/done alone.
      const st = String(target.status).toLowerCase();
      if (st === "waiting" || st === "called") {
        await api.updateQueueStatus(target.id, "current");
        if (gen !== selectGenRef.current) return;
        await refreshQueue();
      }
    } catch (ex) {
      if (gen !== selectGenRef.current) return;
      toast(ex instanceof Error ? ex.message : "Patient load failed", "err");
    }
  }

  function addHit(hit: MedicineHit) {
    if (!patient) {
      toast("Select a patient from today’s queue first, then add medicines", "err");
      return;
    }
    const maxLines = getOrgPublicCached().maxRxLines;
    if (lines.length >= maxLines) {
      toast(`Super Admin limit: max ${maxLines} medicine lines per Rx`, "err");
      return;
    }
    rememberRecent(hit.medicineId);
    setLines((prev) => [...prev, newLine(hit)]);
    setDrugQ("");
    setHits([]);
    setPrefsTick((n) => n + 1);
    metrics.track("drug_add", { medicineId: hit.medicineId });
  }

  async function applyTemplate(id: string) {
    const tpl = templateById(id);
    if (!tpl) return;
    if (!patient) {
      toast("Select a patient from today’s queue first, then apply a template", "err");
      return;
    }
    setComplaint(tpl.chiefComplaint);
    setDiagnosis(tpl.diagnosis);
    setAdvice(tpl.advice);
    setAdviceBn(tpl.adviceBn);
    setFollowUp(tpl.followUpDays ? addDaysIso(tpl.followUpDays) : "");
    const added: RxLineDraft[] = [];
    const missing: string[] = [];
    for (const m of tpl.meds) {
      try {
        const found = await api.searchMedicines(m.query, 3);
        const hit = found[0];
        if (hit) {
          added.push({
            ...newLine(hit),
            dose: m.dose,
            frequency: normalizeFrequency(m.frequency),
            durationDays: m.durationDays,
            instruction: m.instruction,
            instructionBn: m.instructionBn || "",
          });
        } else {
          missing.push(m.query);
        }
      } catch (err) {
        missing.push(m.query);
        toast(err instanceof Error ? err.message : "Medicine search failed", "err");
      }
    }
    if (added.length) setLines(added);
    metrics.track("template_apply", { templateId: id, added: added.length });
    if (missing.length && !added.length) {
      toast(
        `Template medicines not in catalog (${missing.join(", ")}). Re-seed DGDA drugs or search manually.`,
        "err"
      );
    } else if (missing.length) {
      toast(`Template applied · missing: ${missing.join(", ")}`, "info");
    } else {
      toast(`Template: ${tpl.label}`, "ok");
    }
  }

  async function printSigned(rxMeta: {
    id: string;
    authoredOn?: string;
    shareToken?: string;
    verifyCode?: string;
  }) {
    if (!patient) return;
    if (!getOrgPublicCached().features.print) {
      toast("Pad print is locked by Super Admin", "err");
      return;
    }
    try {
      await printPad({
        patient: patient as unknown as Record<string, unknown>,
        meds: lines as unknown as Array<Record<string, unknown>>,
        diagnosis,
        advice,
        adviceBn,
        complaint,
        followUp,
        chamber: chamber as unknown as Record<string, unknown>,
        doctor: session?.doctor as unknown as Record<string, unknown>,
        queueRow: selected as unknown as Record<string, unknown>,
        rxMeta,
        paper,
        locale,
      });
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Print failed", "err");
    }
  }

  async function onSign(opts?: { forceCdss?: boolean }) {
    if (!getOrgPublicCached().features.prescriptionSign) {
      toast("Prescription signing is locked by Super Admin", "err");
      return;
    }
    if (!patient || !chamberId) {
      toast("Select a queue patient first", "err");
      return;
    }
    if (!lines.length) {
      toast("Add at least one medicine", "err");
      return;
    }
    if (alerts.length && !(opts?.forceCdss || forceCdss)) {
      toast("CDSS alerts present — confirm override or fix lines", "err");
      return;
    }
    setSigning(true);
    rememberPhrases(complaint, diagnosis);
    lines.forEach((l) => {
      if (l.medicineId) rememberLastUsed(l.medicineId, l);
    });
    setPrefsTick((n) => n + 1);

    const linePayload = lines.map((l) => ({
      medicineId: l.medicineId,
      brand: l.brand,
      generic: l.generic,
      strength: l.strength,
      dose: l.dose,
      frequency: formatFrequency(l.frequency, locale),
      duration: formatDurationDays(l.durationDays, locale),
      instructions: locale === "bn" ? l.instructionBn || l.instruction : l.instruction,
      instructionsBn: l.instructionBn || undefined,
    }));

    try {
      const rx = await api.signPrescription({
        patientId: patient.id,
        chamberId,
        chiefComplaint: complaint,
        diagnosis,
        advice,
        adviceBn,
        followUpDate: followUp || undefined,
        lines: linePayload,
      });
      if (selected) {
        try {
          await api.updateQueueStatus(selected.id, "done");
        } catch (qErr) {
          if (isNetworkError(qErr)) {
            enqueue("queue.upsert", {
              id: selected.id,
              chamberId: selected.chamberId || chamberId,
              patientId: patient.id,
              serial: selected.serial,
              status: "done",
              feeBdt: selected.feeBdt,
            });
          }
        }
      }
      upsertLocalRx(rx);
      const url = rx.shareToken ? api.patientShareUrl(rx.shareToken) : "";
      const sharePayload = {
        url,
        code: rx.verifyCode,
        id: rx.id,
        patientPhone: patient.phone,
        patientName: patient.name,
      };
      setLastShare({ url, code: rx.verifyCode, id: rx.id });
      toast(`Signed · verify ${rx.verifyCode || "—"}`, "ok");
      metrics.endVisit({ rxId: rx.id, mode: "api" });
      await printSigned({
        id: rx.id,
        authoredOn: rx.authoredOn,
        shareToken: rx.shareToken,
        verifyCode: rx.verifyCode,
      });
      void flush();
      await afterSignShareAndNext(sharePayload);
    } catch (ex) {
      if (!isNetworkError(ex)) {
        toast(ex instanceof Error ? ex.message : "Sign failed", "err");
        return;
      }
      const rxId = crypto.randomUUID();
      const shareToken = crypto.randomUUID().replace(/-/g, "");
      const verifyCode = (`V${Date.now().toString(36)}${Math.random().toString(36)}`)
        .slice(0, 8)
        .toUpperCase();
      const now = new Date().toISOString();
      // Do not patient.upsert on offline Rx sign — a full replace with thin/empty
      // allergies can wipe the server chart. Queue patients already exist server-side.
      enqueue("prescription.sign", {
        id: rxId,
        patientId: patient.id,
        chamberId,
        chiefComplaint: complaint,
        diagnosis,
        advice,
        adviceBn,
        followUpDate: followUp || undefined,
        signedAt: now,
        shareToken,
        verifyCode,
        lines: linePayload,
        updatedAt: now,
      });
      if (selected) {
        enqueue("queue.upsert", {
          id: selected.id,
          chamberId: selected.chamberId || chamberId,
          patientId: patient.id,
          serial: selected.serial,
          status: "done",
          feeBdt: selected.feeBdt,
          updatedAt: now,
        });
      }
      upsertLocalRx({
        id: rxId,
        patientId: patient.id,
        chamberId,
        status: "signed",
        chiefComplaint: complaint,
        diagnosis,
        advice,
        adviceBn,
        followUpDate: followUp,
        authoredOn: now,
        shareToken,
        verifyCode,
        medications: lines.map((l) => ({
          drugId: l.medicineId || l.key,
          medicineId: l.medicineId,
          brand: l.brand,
          generic: l.generic,
          strength: l.strength,
          dose: l.dose,
          frequency: formatFrequency(l.frequency, locale),
          durationDays: l.durationDays,
          instruction: l.instruction,
          instructionBn: l.instructionBn || "",
        })),
      });
      const offlineUrl = api.patientShareUrl(shareToken);
      setLastShare({ url: offlineUrl, code: verifyCode, id: rxId });
      toast("Server unreachable — signed into sync outbox", "err");
      metrics.endVisit({ rxId, mode: "offline" });
      await printSigned({ id: rxId, authoredOn: now, shareToken, verifyCode });
      void flush();
      await afterSignShareAndNext({
        url: offlineUrl,
        code: verifyCode,
        id: rxId,
        patientPhone: patient.phone,
        patientName: patient.name,
      });
    } finally {
      setSigning(false);
    }
  }

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void onSign();
        return;
      }
      if (isTypingTarget(e.target)) {
        metrics.noteKeystroke();
        return;
      }
      if (e.key === "?" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setHelpOpen(true);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("drug-search")?.focus();
      }
      if (e.key === "n" || e.key === "j") {
        e.preventDefault();
        if (selected) void selectRow(selected, 1);
        else if (queue[0]) void selectRow(queue[0]);
      }
      if (e.key === "p" || e.key === "k") {
        e.preventDefault();
        if (selected) void selectRow(selected, -1);
      }
      if (/^[1-6]$/.test(e.key)) {
        const tpl = RX_TEMPLATES[Number(e.key) - 1];
        if (tpl) {
          e.preventDefault();
          void applyTemplate(tpl.id);
        }
      }
      if (e.key === "y" || e.key === "Y") {
        if (alerts.length) {
          e.preventDefault();
          setForceCdss(true);
          void onSign({ forceCdss: true });
        }
      }
      if (e.key === "Escape") {
        setHelpOpen(false);
        setConflictsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, queue, alerts.length]);

  const conflictCount = listConflicts().filter(
    (c) => c.resolution === "server_wins" || c.resolution === "dead_letter"
  ).length;

  return (
    <div className="workbench">
      <aside className="panel panel-queue">
        <div className="panel-head">
          <h2>Today&apos;s queue</h2>
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => void refreshQueue()}>
            Refresh
          </button>
        </div>
        <div className="panel-body">
          {!chamberId ? (
            <p className="muted empty-hint">No chamber on session.</p>
          ) : queue.length === 0 ? (
            <p className="muted empty-hint">No patients waiting.</p>
          ) : (
            <ul className="queue-list">
              {queue.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className={`queue-item ${selected?.id === row.id ? "active" : ""}`}
                    onClick={() => void selectRow(row)}
                  >
                    <div>
                      <span className="serial">#{row.serial}</span> · {row.status}
                    </div>
                    <strong>{row.patient?.name || "Patient"}</strong>
                    <div className="muted small">{row.checkedInAt}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="panel-brand">
          <PharmaSpotlight key={orgTick} variant="workbench" />
        </div>
        <div className="panel-foot">
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => setHelpOpen(true)}>
            Shortcuts (?)
          </button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => setConflictsOpen(true)}>
            Conflicts ({conflictCount || getStatus().lastConflicts})
          </button>
        </div>
      </aside>

      <section className="panel panel-rx">
        <div className="panel-head">
          <h2>Prescription</h2>
          <div className="panel-head-tools">
            <label className="field field-inline">
              <span>Pad</span>
              <select value={paper} onChange={(e) => setPaper(e.target.value as "a5" | "a4")}>
                <option value="a5">A5</option>
                <option value="a4">A4</option>
              </select>
            </label>
            <label className="field field-inline">
              <span>Language</span>
              <select
                value={locale}
                onChange={(e) => setLocale(e.target.value as "en" | "bn")}
              >
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
              </select>
            </label>
          </div>
        </div>

        {patient ? (
          <div className="patient-chip">
            <strong>{patient.name}</strong>
            <span>
              {patient.ageYears != null ? `${patient.ageYears}y` : "—"} · {patient.sex || "—"}
            </span>
            <span>{patient.phone || "no phone"}</span>
            {patient.allergies?.length ? (
              <span className="error">Allergies: {patient.allergies.join(", ")}</span>
            ) : (
              <span className="muted">No allergies listed</span>
            )}
          </div>
        ) : (
          <p className="muted empty-hint">Select a patient from the queue (N/J next, P/K prev).</p>
        )}

        {patient ? (
          <div className="chip-row" style={{ marginBottom: 10 }}>
            <span className="chip-label">Allergies</span>
            <div className="seg-group" role="group" aria-label="Quick allergies">
              {ALLERGY_QUICK.map((label) => {
                const active =
                  label === "NKDA"
                    ? (patient.allergies || []).some((a) => a.toUpperCase() === "NKDA")
                    : (patient.allergies || []).some(
                        (a) => a.toLowerCase() === label.toLowerCase()
                      );
                return (
                  <button
                    key={label}
                    type="button"
                    className={`chip ${active ? "active" : ""}`}
                    title="Doctor-only — assistants cannot edit allergies"
                    onClick={() => toggleAllergyChip(label)}
                  >
                    {label}
                  </button>
                );
              })}
              {(patient.allergies || []).length ? (
                <button
                  type="button"
                  className="chip"
                  title="Clear allergy list"
                  onClick={() => void applyAllergies([])}
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {patient ? (
          <div className="chip-row" style={{ marginBottom: 10 }}>
            <span className="chip-label">Flags</span>
            <div className="seg-group" role="group" aria-label="Clinical flags for CDSS">
              {CONDITION_QUICK.map((label) => {
                const active = (patient.conditions || []).some(
                  (a) => a.toLowerCase() === label.toLowerCase()
                );
                return (
                  <button
                    key={label}
                    type="button"
                    className={`chip ${active ? "active" : ""}`}
                    title="Doctor-only clinical flags (pregnancy / renal / hepatic)"
                    onClick={() => toggleConditionChip(label)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {patient?.chronicMeds?.length ? (
          <div className="chip-row" style={{ marginBottom: 10 }}>
            <span className="chip-label">Chronic</span>
            <div className="seg-group" role="group" aria-label="Chronic medicines">
              {patient.chronicMeds.map((line) => (
                <button
                  key={line}
                  type="button"
                  className="chip"
                  onClick={() => {
                    setDrugQ(line.split(" ")[0] || line);
                    metrics.track("chronic_add", { line });
                  }}
                >
                  {line}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="chip-row" style={{ marginBottom: 10 }}>
          <span className="chip-label">Templates</span>
          <div className="seg-group" role="group" aria-label="Rx templates">
            {RX_TEMPLATES.map((t, i) => (
              <button
                key={t.id}
                type="button"
                className="chip"
                title={`Key ${i + 1}`}
                onClick={() => void applyTemplate(t.id)}
              >
                <span className="mono">{i + 1}</span> {t.label}
              </button>
            ))}
          </div>
        </div>

        <p className="voice-hint">
          Headset dictation: click <strong>Mic</strong> on a field (or Alt+M), speak — text fills automatically.
          Works in the desktop app (Electron) and browser; allow microphone once if prompted.
        </p>
        <div className="rx-grid">
          <label className="field">
            <div className="field-head">
              <span>Chief complaint</span>
              <DictationMic value={complaint} onTranscript={setComplaint} label="Dictate complaint" />
            </div>
            <input
              value={complaint}
              list="complaint-suggest"
              onChange={(e) => setComplaint(e.target.value)}
              onKeyDown={dictationHotkey}
            />
            <datalist id="complaint-suggest">
              {prefs.complaints.slice(0, 8).map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <div className="field-head">
              <span>Diagnosis</span>
              <DictationMic value={diagnosis} onTranscript={setDiagnosis} label="Dictate diagnosis" />
            </div>
            <input
              value={diagnosis}
              list="dx-suggest"
              onChange={(e) => setDiagnosis(e.target.value)}
              onKeyDown={dictationHotkey}
            />
            <datalist id="dx-suggest">
              {prefs.diagnoses.slice(0, 8).map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>

          <div>
            <label className="field">
              <div className="field-head">
                <span>Add medicine</span>
                <DictationMic
                  value={drugQ}
                  onTranscript={setDrugQ}
                  label="Dictate medicine search"
                />
              </div>
              <input
                id="drug-search"
                value={drugQ}
                onChange={(e) => setDrugQ(e.target.value)}
                onKeyDown={dictationHotkey}
                disabled={!getOrgPublicCached().features.medicineSearch}
                placeholder={
                  !getOrgPublicCached().features.medicineSearch
                    ? "Medicine search locked by Super Admin"
                    : patient
                      ? "Brand or generic… (Ctrl+K)"
                      : "Search formulary… (select a patient to attach lines)"
                }
              />
            </label>
            {!getOrgPublicCached().features.medicineSearch && (
              <p className="muted small" style={{ margin: "4px 0 0" }}>
                Medicine search is locked by Super Admin.
              </p>
            )}
            {!patient && getOrgPublicCached().features.medicineSearch && (
              <p className="muted small" style={{ margin: "4px 0 0" }}>
                Pick a queue patient before signing — you can still search the drug list now.
              </p>
            )}
            {drugQ.trim() && drugBusy && (
              <p className="muted small" style={{ margin: "4px 0 0" }}>
                Searching…
              </p>
            )}
            {drugQ.trim() &&
              !drugBusy &&
              hits.length === 0 &&
              getOrgPublicCached().features.medicineSearch && (
              <p className="muted small" style={{ margin: "4px 0 0" }}>
                No matches for “{drugQ.trim()}”. Try another brand or generic spelling.
              </p>
            )}
            {hits.length > 0 && (
              <>
                <ul className="search-results">
                  {hits.map((h) => {
                    const fav = prefs.favorites.includes(h.medicineId);
                    return (
                      <li key={h.medicineId} className="search-hit">
                        <button type="button" className="search-hit-main" onClick={() => addHit(h)}>
                          <strong>{h.brand}</strong>
                          <span className="search-hit-meta">
                            {h.generic} {h.strength}
                            {h.form ? ` · ${h.form}` : ""}
                          </span>
                        </button>
                        <button
                          type="button"
                          className={`search-hit-fav ${fav ? "is-fav" : ""}`}
                          title={fav ? "Remove favorite" : "Save favorite"}
                          aria-pressed={fav}
                          aria-label={fav ? "Remove favorite" : "Save favorite"}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleFavorite(h.medicineId);
                            setPrefsTick((n) => n + 1);
                          }}
                        >
                          {fav ? "★" : "☆"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {hits.length >= drugLimit && drugLimit < 48 ? (
                  <button
                    type="button"
                    className="secondary search-more"
                    disabled={drugBusy}
                    onClick={() => setDrugLimit((n) => Math.min(48, n + 12))}
                  >
                    Show more matches
                  </button>
                ) : null}
              </>
            )}
          </div>

          <div className="rx-lines">
            {lines.map((line) => (
              <div className="rx-line" key={line.key}>
                <div>
                  <strong>{line.brand}</strong>
                  <div className="muted small">
                    {line.generic} {line.strength}
                  </div>
                  <div className="chip-row rx-line-chips">
                    <div className="seg-group freq-seg" role="group" aria-label="How often">
                      {FREQ_OPTIONS.slice(0, 4).map((f) => {
                        const active = normalizeFrequency(line.frequency) === f.value;
                        const label = formatFrequency(f.value, locale);
                        return (
                          <button
                            key={f.value}
                            type="button"
                            className={`chip chip-sm chip-freq ${active ? "active" : ""}`}
                            title={label}
                            onClick={() =>
                              setLines((prev) =>
                                prev.map((l) =>
                                  l.key === line.key ? { ...l, frequency: f.value } : l
                                )
                              )
                            }
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="seg-group" role="group" aria-label="How many days">
                      {DAY_CHIPS.map((d) => {
                        const label = formatDurationDays(d, locale);
                        return (
                          <button
                            key={d}
                            type="button"
                            className={`chip chip-sm ${line.durationDays === d ? "active" : ""}`}
                            title={label}
                            onClick={() =>
                              setLines((prev) =>
                                prev.map((l) =>
                                  l.key === line.key ? { ...l, durationDays: d } : l
                                )
                              )
                            }
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <div className="field rx-dose" style={{ margin: 0 }}>
                  <DictationMic
                    mode="text"
                    value={line.dose}
                    onTranscript={(next) =>
                      setLines((prev) =>
                        prev.map((l) => (l.key === line.key ? { ...l, dose: next } : l))
                      )
                    }
                    label="Dictate dose"
                  />
                  <input
                    aria-label="Dose"
                    value={line.dose}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l) => (l.key === line.key ? { ...l, dose: e.target.value } : l))
                      )
                    }
                    onKeyDown={dictationHotkey}
                  />
                </div>
                <select
                  className="rx-ctrl rx-freq-select"
                  aria-label="How often"
                  value={normalizeFrequency(line.frequency)}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l) =>
                        l.key === line.key
                          ? { ...l, frequency: normalizeFrequency(e.target.value) }
                          : l
                      )
                    )
                  }
                >
                  {FREQ_OPTIONS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {formatFrequency(f.value, locale)}
                    </option>
                  ))}
                  {!FREQ_OPTIONS.some((f) => f.value === normalizeFrequency(line.frequency)) &&
                  line.frequency ? (
                    <option value={normalizeFrequency(line.frequency)}>
                      {formatFrequency(line.frequency, locale)}
                    </option>
                  ) : null}
                </select>
                <input
                  className="rx-ctrl rx-days"
                  type="number"
                  min={1}
                  aria-label="Days"
                  title={formatDurationDays(line.durationDays, locale)}
                  value={line.durationDays}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l) =>
                        l.key === line.key
                          ? { ...l, durationDays: Number(e.target.value) || 1 }
                          : l
                      )
                    )
                  }
                />
                <button
                  className="btn btn-ghost rx-remove"
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                >
                  Remove
                </button>
                <div className="chip-row" style={{ gridColumn: "1 / -1" }}>
                  <span className="chip-label">Instr.</span>
                  <div className="seg-group" role="group" aria-label="Instructions">
                    {INSTR_CHIPS.map((c) => {
                      const label = locale === "bn" ? c.bn : c.en;
                      const active =
                        line.instruction === c.en ||
                        line.instructionBn === c.bn ||
                        (locale === "bn" ? line.instruction === c.bn : false);
                      return (
                        <button
                          key={c.en}
                          type="button"
                          className={`chip chip-sm ${active ? "active" : ""}`}
                          title={`${c.en} / ${c.bn}`}
                          onClick={() =>
                            setLines((prev) =>
                              prev.map((l) =>
                                l.key === line.key
                                  ? { ...l, instruction: c.en, instructionBn: c.bn }
                                  : l
                              )
                            )
                          }
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {cdssAll.length ? (
            <div className="banner" role="alert">
              <strong>CDSS</strong>
              <div>
                {cdssAll.map((a) => (
                  <div key={a.id}>{a.message}</div>
                ))}
              </div>
              {alerts.length ? (
                <label className="small">
                  <input
                    type="checkbox"
                    checked={forceCdss}
                    onChange={(e) => setForceCdss(e.target.checked)}
                  />{" "}
                  Override high/medium alerts (Y)
                </label>
              ) : null}
            </div>
          ) : null}

          {patient ? (
            <div style={{ marginBottom: 12 }}>
              <div className="chip-row">
                <span className="chip-label">Labs</span>
                <span className="muted small">
                  {labs.length ? `${labs.length} result(s)` : "No labs yet — attach below (LIS-ready)"}
                </span>
              </div>
              {labs.length ? (
                <ul className="muted small" style={{ margin: "4px 0 8px", paddingLeft: 18 }}>
                  {labs.slice(0, 6).map((lab) => (
                    <li key={lab.id}>
                      <strong>{lab.name}</strong>: {lab.value}
                      {lab.unit ? ` ${lab.unit}` : ""}
                      {lab.flag ? ` · ${lab.flag}` : ""}
                      <span className="muted"> · {String(lab.observedAt).slice(0, 10)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="actions-row">
                <input
                  className="header-select"
                  style={{ minWidth: 120 }}
                  placeholder="Test name"
                  value={labName}
                  onChange={(e) => setLabName(e.target.value)}
                  aria-label="Lab test name"
                />
                <input
                  className="header-select"
                  style={{ minWidth: 80 }}
                  placeholder="Value"
                  value={labValue}
                  onChange={(e) => setLabValue(e.target.value)}
                  aria-label="Lab value"
                />
                <input
                  className="header-select"
                  style={{ minWidth: 64 }}
                  placeholder="Unit"
                  value={labUnit}
                  onChange={(e) => setLabUnit(e.target.value)}
                  aria-label="Lab unit"
                />
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  disabled={labBusy}
                  onClick={() => void addLabRow()}
                >
                  {labBusy ? "Saving…" : "Attach lab"}
                </button>
              </div>
            </div>
          ) : null}

          <div className="chip-row">
            <span className="chip-label">Advice</span>
            <div className="seg-group" role="group" aria-label="Advice templates">
              {ADVICE_PAIRS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="chip"
                  onClick={() => {
                    setAdvice(p.en);
                    setAdviceBn(p.bn);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <div className="field-head">
              <span>Advice (EN)</span>
              <DictationMic value={advice} onTranscript={setAdvice} label="Dictate advice EN" />
            </div>
            <textarea
              rows={2}
              value={advice}
              onChange={(e) => setAdvice(e.target.value)}
              onKeyDown={dictationHotkey}
            />
          </label>
          <label className="field">
            <div className="field-head">
              <span>Advice (BN)</span>
              <DictationMic value={adviceBn} onTranscript={setAdviceBn} label="Dictate advice BN" />
            </div>
            <textarea
              rows={2}
              value={adviceBn}
              onChange={(e) => setAdviceBn(e.target.value)}
              onKeyDown={dictationHotkey}
            />
          </label>
          <div className="chip-row">
            <span className="chip-label">Follow-up</span>
            <div className="seg-group" role="group" aria-label="Follow-up shortcuts">
              {FOLLOWUP_CHIPS.map((c) => (
                <button
                  key={String(c.days)}
                  type="button"
                  className="chip"
                  onClick={() => setFollowUp(c.days == null ? "" : addDaysIso(c.days))}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>Follow-up date</span>
            <input type="date" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
          </label>

          <div className="actions-row">
            <button
              className="btn"
              type="button"
              disabled={
                !patient || signing || !getOrgPublicCached().features.prescriptionSign
              }
              title={
                !getOrgPublicCached().features.prescriptionSign
                  ? "Signing locked by Super Admin"
                  : !patient
                    ? "Select a patient from today’s queue first"
                    : signing
                      ? "Signing…"
                      : "Sign prescription and print pad"
              }
              onClick={() => void onSign()}
            >
              {signing ? "Signing…" : "Sign + print"}
            </button>
            {lastShare?.url && getOrgPublicCached().features.share ? (
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => {
                  if (lastShare.id) {
                    void api
                      .sharePrescription(lastShare.id, {
                        channel: "sms",
                        phone: patient?.phone,
                      })
                      .then(() => toast("Share requested", "ok"))
                      .catch((ex) =>
                        toast(ex instanceof Error ? ex.message : "Share failed", "err")
                      );
                  }
                  void openExternal(lastShare.url);
                }}
              >
                Share / open link
              </button>
            ) : null}
            {lastShare?.url && getOrgPublicCached().features.share ? (
              <button
                className="btn btn-secondary"
                type="button"
                title="Open WhatsApp with prescription link"
                onClick={() => {
                  const wa = buildWhatsAppShareUrl({
                    phone: patient?.phone,
                    shareUrl: lastShare.url,
                    verifyCode: lastShare.code,
                    patientName: patient?.name,
                  });
                  if (!wa) {
                    toast("Could not build WhatsApp link", "err");
                    return;
                  }
                  if (lastShare.id) {
                    void api
                      .sharePrescription(lastShare.id, {
                        channel: "whatsapp",
                        phone: patient?.phone,
                      })
                      .catch(() => undefined);
                  }
                  void openExternal(wa);
                  toast("WhatsApp opened", "ok");
                }}
              >
                WhatsApp
              </button>
            ) : null}
            {lastShare?.url && !getOrgPublicCached().features.share ? (
              <span className="muted small">Share locked by Super Admin</span>
            ) : null}
            {lastShare?.id ? (
              <button
                className="btn btn-ghost"
                type="button"
                onClick={() =>
                  void printSigned({
                    id: lastShare.id!,
                    shareToken: lastShare.url.split("token=")[1],
                    verifyCode: lastShare.code,
                  })
                }
              >
                Re-print
              </button>
            ) : null}
          </div>

          {lastShare ? (
            <p className="muted small">
              Verify <kbd>{lastShare.code || "—"}</kbd>
              {lastShare.url ? (
                <>
                  {" "}
                  · <a href={lastShare.url}>{lastShare.url}</a>
                </>
              ) : null}
            </p>
          ) : null}

          {history.length ? (
            <div>
              <h3 style={{ fontSize: "0.95rem" }}>Recent Rx (local + API)</h3>
              <ul className="muted small">
                {history.slice(0, 5).map((rx) => (
                  <li key={rx.id}>
                    {String(rx.authoredOn).slice(0, 10)} · {rx.diagnosis || "—"} ·{" "}
                    {rx.verifyCode || "local"}
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => {
                        setComplaint(rx.chiefComplaint || "");
                        setDiagnosis(rx.diagnosis || "");
                        setAdvice(rx.advice || "");
                        setAdviceBn(rx.adviceBn || "");
                        setLines(
                          (rx.medications || []).map((m) => ({
                            key: `${m.drugId}-${Math.random().toString(16).slice(2)}`,
                            medicineId: m.medicineId,
                            brand: m.brand,
                            generic: m.generic,
                            strength: m.strength,
                            dose: m.dose,
                            frequency: normalizeFrequency(m.frequency),
                            durationDays: m.durationDays,
                            instruction: m.instruction || "",
                            instructionBn: m.instructionBn || "",
                          }))
                        );
                        metrics.track("rerx", { rxId: rx.id });
                      }}
                    >
                      Re-Rx
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <pre className="metrics-pre muted small">{metrics.report()}</pre>
        </div>
      </section>

      {helpOpen ? (
        <div className="wb-overlay" role="dialog" aria-modal="true">
          <div className="wb-overlay-card">
            <div className="actions-row" style={{ justifyContent: "space-between" }}>
              <h2 style={{ margin: 0 }}>Keyboard shortcuts</h2>
              <button className="btn btn-ghost" type="button" onClick={() => setHelpOpen(false)}>
                Close
              </button>
            </div>
            <table className="table">
              <tbody>
                <tr>
                  <td>
                    <kbd>N</kbd>/<kbd>J</kbd>
                  </td>
                  <td>Next queue patient</td>
                </tr>
                <tr>
                  <td>
                    <kbd>P</kbd>/<kbd>K</kbd>
                  </td>
                  <td>Previous queue patient</td>
                </tr>
                <tr>
                  <td>
                    <kbd>1</kbd>–<kbd>6</kbd>
                  </td>
                  <td>Apply visit template</td>
                </tr>
                <tr>
                  <td>
                    <kbd>Ctrl</kbd>+<kbd>K</kbd>
                  </td>
                  <td>Focus drug search</td>
                </tr>
                <tr>
                  <td>
                    <kbd>Y</kbd>
                  </td>
                  <td>CDSS override + sign</td>
                </tr>
                <tr>
                  <td>
                    <kbd>Ctrl</kbd>+<kbd>Enter</kbd>
                  </td>
                  <td>Sign + print</td>
                </tr>
                <tr>
                  <td>
                    <kbd>?</kbd>
                  </td>
                  <td>This help</td>
                </tr>
              </tbody>
            </table>
            <p className="muted small">Visit flow (this PC only):</p>
            <label className="field field-check">
              <span>After sign</span>
              <span className="field-check-control">
                <input
                  type="checkbox"
                  checked={visitPrefs.autoWhatsApp}
                  onChange={(e) =>
                    setVisitPrefs(saveVisitFlowPrefs({ autoWhatsApp: e.target.checked }))
                  }
                />
                <span className="field-check-caption">Open WhatsApp with Rx link</span>
              </span>
            </label>
            <label className="field field-check">
              <span>After sign</span>
              <span className="field-check-control">
                <input
                  type="checkbox"
                  checked={visitPrefs.autoNextPatient}
                  onChange={(e) =>
                    setVisitPrefs(saveVisitFlowPrefs({ autoNextPatient: e.target.checked }))
                  }
                />
                <span className="field-check-caption">Open next waiting patient</span>
              </span>
            </label>
            <p className="muted small">
              Mic: Shift+click toggles English / বাংলা dictation. CDSS includes DDI + pregnancy/renal
              flags.
            </p>
            <p className="muted small">Phase D metrics (local):</p>
            <pre className="metrics-pre">{metrics.report()}</pre>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => {
                metrics.resetMetrics();
                toast("Metrics reset", "ok");
              }}
            >
              Reset metrics
            </button>
          </div>
        </div>
      ) : null}

      <ConflictPanel open={conflictsOpen} onClose={() => setConflictsOpen(false)} />
    </div>
  );
}
