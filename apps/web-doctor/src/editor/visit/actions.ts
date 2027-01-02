import { useMemo } from "react";
import * as api from "../../api/client";
import type { Patient, Prescription, QueueRow } from "../../api/types";
import { allowedContent, allowedLines, leftOutText, rxLimitProblem } from "../../catalog/blocklist";
import { latestDraft, type Draft } from "../../doctorData/drafts";
import { useAuth } from "../../lib/auth";
import { doctorDoesOwnIntake, refreshChamberDeskStatus } from "../../lib/chamberAssistantPref";
import { getDialog } from "../../lib/dialog";
import { useLocale } from "../../lib/i18n";
import { getOrgPublicCached, loadOrgPublic } from "../../lib/orgControls";
import { localPatient, localRxForPatient, markLocalRxSuperseded, upsertLocalRx } from "../../lib/ehr";
import { withLocalRx } from "../../lib/ehrRules";
import { useToast } from "../../lib/toast";
import { cachedDefaultProfile, resolveDefaultProfile } from "../../print-profiles/api";
import { builtInConfig } from "../../print-profiles/defaults";
import { tweakedConfig, type PrintTweaks } from "../../print-profiles/once";
import { downloadPdf } from "../../print-profiles/pdf";
import { printWithProfile } from "../../print-profiles/print";
import type { PrintProfileConfig } from "../../print-profiles/types";
import { flush, isNetworkError, pendingPrescriptionSign, syncOnline } from "../../sync/engine";
import { draftWhen } from "./draftWhen";
import { countUses } from "../../doctorData/items";
import { todayIso } from "../sections/shared/padFormat";
import { notesInSection } from "../sections/shared/recentTerms";
import { newUses } from "../../doctorData/learn";
import { SPECIALTY_FORMS } from "../sections/specialties/forms";
import { formTexts } from "../sections/specialties/forms/learned";
import { fitsOneChild } from "../sections/medicine/childDose";
import { rememberDose } from "../sections/medicine/model";
import { calcPatient, staleCalcFindings } from "../sections/onExamination/calc";
import { useEditor } from "../store/context";
import type { RxContentV2 } from "../content";
import type { SavedRx } from "../store/VisitStore";
import { INTERACTION_SHEET } from "../safety/interactionOverrides";
import { blocking, rxAlerts, staleInteractionOverrides, warnings } from "../safety/rxSafety";
import { enqueueQueueDone, finishOfflineSave } from "./offlineSign";
import { printData, signPayload } from "./output";
import type { Handoff } from "./handoff";
import { contentFromPast, startingVitals } from "./pastVisit";
import { startRepeat, withSaved } from "./repeat";
import { flySave, saveInFlight, saveSettled } from "./saveFlight";
import { forgetOpenVisit, readOpenVisit, rememberOpenVisit } from "./visitMemory";

/** Flush the outbox; if another flush is already running, wait for that one to finish. */
async function flushPendingSign(id: string) {
  const first = await flush();
  if (!pendingPrescriptionSign(id)) return;
  if (!first.deferred) return;
  for (let i = 0; i < 25 && pendingPrescriptionSign(id); i += 1) {
    await new Promise((r) => setTimeout(r, 200));
  }
  if (pendingPrescriptionSign(id)) await flush();
}

/** Server list plus any Rx signed on this computer that has not synced yet. */
function mergeLocalRx(patientId: string, list: Prescription[] | null) {
  return withLocalRx(list, localRxForPatient(patientId), pendingPrescriptionSign);
}

/** The prescription saved last for each patient since the app opened. */
const justSaved = new Map<string, { rx: Prescription; previousId?: string }>();

function markQueueDoneLocal(visit: { queueRow: QueueRow | null }) {
  if (visit.queueRow) visit.queueRow = { ...visit.queueRow, status: "done" };
}

const errText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** The chamber the doctor is working in. */
export function useChamber() {
  const { session } = useAuth();
  const id = session?.activeChamberId || session?.chambers[0]?.id || null;
  const chamber = session?.chambers.find((c) => c.id === id) ?? session?.chambers[0];
  return { chamberId: id, chamber, doctor: session?.doctor };
}

/** The print profile to use: the chamber's default, else the built-in layout on the chamber's paper (A4 or A5). */
export async function profileConfig(chamberId: string | null, paper?: string | null): Promise<PrintProfileConfig> {
  const p = await resolveDefaultProfile(chamberId).catch(() => null);
  return p?.config ?? builtInConfig(paper);
}

/** How one printing differs from the usual: another print profile, or parts left out. */
export type PrintChoice = { cfg: PrintProfileConfig; tweaks: PrintTweaks };

/**
 * Visit actions: select a patient, save (sign), print, send SMS, start over.
 * Each one checks what it needs and says what is missing in plain words.
 */
export function useVisitActions() {
  const { doc, ui, visit, doctorId, drafts } = useEditor();
  const { session } = useAuth();
  const { chamberId, chamber, doctor } = useChamber();
  const { toast } = useToast();
  const { locale } = useLocale();

  return useMemo(() => {
    let chartStart = 0;
    const loadPast = async (patientId: string) => {
      visit.setPastRx([], true);
      try {
        const list = await api.prescriptionsForPatient(patientId);
        if (visit.patient?.id === patientId) visit.setPastRx(mergeLocalRx(patientId, list));
      } catch {
        if (visit.patient?.id === patientId) visit.setPastRx(mergeLocalRx(patientId, null));
      }
    };

    const said = (text: string, dropped: string[]) => toast(dropped.length ? `${text}. ${leftOutText(dropped)}`.replace("..", ".") : text, dropped.length ? "err" : "ok");

    const copyPast = (past: RxContentV2, text: string) => {
      const { content, dropped } = allowedContent(past);
      said(text, dropped);
      const vitals = { ...doc.content.oe.vitals };
      doc.replace(content);
      for (const [k, v] of Object.entries(vitals)) if (v) doc.setVital(k as never, v);
      // A copied BSA or MAP follows today's vitals even when O/E stays closed.
      for (const s of staleCalcFindings(doc.content.oe.findings, doc.content.oe.vitals, calcPatient(visit.patient))) {
        doc.updateItem("oe", s.index, { value: s.value });
      }
    };

    /** Puts a draft on the pad, with the saved prescription it changes or none. */
    const writeDraft = (d: Draft, text: string) => {
      const { dropped } = allowedContent(d.content);
      const parked = drafts.holdsWriting && drafts.activeId !== d.id;
      if (!drafts.open(d.id)) {
        toast("This draft is no longer available", "err");
        return;
      }
      said(parked ? `${text}. What you wrote before is kept as another draft.` : text, dropped);
    };

    const selectPatient = (p: Patient, queueRow: QueueRow | null = null) => {
      const prev = visit.patient;
      // Picking the same serial again must not wipe a just-saved Rx or drop previousId.
      if (prev?.id === p.id && !(visit.repeat?.patientId === p.id)) {
        if (queueRow) visit.queueRow = queueRow;
        if (chamberId) visit.chamberId = chamberId;
        visit.close();
        return;
      }
      // A new patient always starts a blank pad. Vitals from the previous
      // patient must not stay, even when nothing else was written.
      if (prev && prev.id !== p.id) {
        const saving = drafts.saving;
        if (drafts.leave() && !saving) {
          toast(`${prev.name}'s unsaved prescription is kept. Open ${prev.name} again to continue it.`, "ok");
        }
        doc.clear();
      } else if (prev) {
        drafts.leave();
        doc.clear();
      } else if (visit.saved) {
        doc.clear();
      }
      visit.setPatient(p, queueRow, chamberId);
      rememberOpenVisit({ doctorId, chamberId, patientId: p.id });
      const copying = visit.repeat?.patientId === p.id;
      for (const [k, v] of Object.entries(startingVitals(p, queueRow))) {
        if (!doc.content.oe.vitals[k as keyof typeof doc.content.oe.vitals]) doc.setVital(k as never, v);
      }
      const repeat = copying ? visit.repeat!.content : null;
      visit.startFrom(null);
      if (repeat) copyPast(repeat, "Prescription copied. Change what you need.");
      const open = visit.resumeDraftId ?? undefined;
      visit.resumeDraft(null);
      void drafts.begin(p, { open, copied: !!repeat });
      visit.close();
      void loadPast(p.id);
      // Opening a waiting patient brings them into the room: the queue shows them as "Now seeing"
      // and their appointment as "Room in". Whoever was in goes back to the front of the queue.
      // Silent: only the queue's own call buttons are read aloud.
      if (queueRow && queueRow.status === "waiting" && chamberId) {
        void api.bringIntoRoom(queueRow.id).catch(() => undefined);
      }
    };

    /** Header chamber changed: keep any unsaved writing, then drop the open visit. */
    const leaveOpenVisit = () => {
      if (!visit.patient) return;
      drafts.leave();
      doc.clear();
      visit.setPatient(null);
      forgetOpenVisit(doctorId);
      ui.close();
    };

    /** For the next patient. A draft the doctor saved stays in the list; anything else unsaved goes. */
    const newPrescription = () => {
      drafts.abandon();
      doc.clear();
      visit.setPatient(null);
      forgetOpenVisit(doctorId);
      visit.startFrom(null);
      ui.close();
      visit.open("patient");
    };

    /** An empty pad for the same patient, as a prescription of its own. */
    const blankPrescription = () => {
      const p = visit.patient;
      const was = visit.saved?.id;
      drafts.blank();
      doc.clear();
      visit.setSaved(null);
      ui.close();
      if (!p) return;
      // The prescription just finished is now this patient's last visit.
      const last = justSaved.get(p.id);
      if (was && last?.rx.id === was) visit.setPastRx(withSaved([...visit.pastRx], last.rx, last.previousId));
      for (const [k, v] of Object.entries(startingVitals(p, visit.queueRow))) doc.setVital(k as never, v);
    };

    const saveDraft = async () => {
      if (!visit.patient) {
        toast("Select the patient first", "err");
        visit.open("patient");
        return;
      }
      if (!doc.hasWriting) {
        toast("Write the prescription first", "err");
        return;
      }
      if (isSavedNow()) {
        toast("This prescription is saved already", "ok");
        return;
      }
      const patientId = visit.patient.id;
      await drafts.settled();
      const earlier = drafts.offer;
      let replace: string | undefined;
      if (earlier) {
        const choice = await getDialog().choose(
          `${visit.patient?.name ?? "This patient"} already has an earlier draft from ${draftWhen(earlier.savedAt)}. Keep both drafts, or replace the earlier one?`,
          { title: "Save draft", confirmText: "Keep both", otherText: "Replace earlier draft" },
        );
        if (choice === "cancel") return;
        if (choice === "other") replace = earlier.id;
      }
      if (visit.patient?.id !== patientId) return;
      if (await drafts.save(replace)) {
        const where = syncOnline() ? "Draft saved." : "Draft saved on this computer. It will sync when the connection returns.";
        toast(`${where} Find it under More, Drafts.`, "ok");
      } else toast("This computer could not keep the draft. Save the prescription instead.", "err");
    };

    /** Opens a draft from the list. A finished serial or a day with no serial still opens, because drafts last 14 days. */
    const openDraft = async (d: Draft) => {
      visit.close();
      if (visit.patient?.id === d.patient.id) {
        writeDraft(d, "Draft opened");
        return;
      }
      const fresh = await api.getPatient(d.patient.id).catch(() => null);
      const patient = fresh ?? d.patient;
      let row: QueueRow | null = null;
      if (chamberId) {
        try {
          const queue = await api.listQueue(chamberId);
          row =
            queue.find((r) => r.patientId === patient.id && r.status !== "done" && r.status !== "skipped") ??
            queue.find((r) => r.patientId === patient.id) ??
            null;
        } catch {
          row = null;
        }
      }
      visit.resumeDraft(d.id);
      selectPatient(row?.patient ?? patient, row);
    };

    /** Copies one of the open patient's past prescriptions as a new one. */
    const repeatAs = (rx: Prescription, text: string) =>
      startRepeat(visit, drafts, () => copyPast(contentFromPast(rx, undefined, visit.patient?.id), text));

    const repeatLast = () => {
      const last = visit.lastVisit;
      if (last) repeatAs(last, "Last visit copied. Change what you need.");
    };

    const repeatPast = (rx: Prescription) => repeatAs(rx, "Prescription copied. Change what you need.");

    /**
     * Opens a patient sent from their chart, by the same rules as the drawer:
     * today's serial when they have one, else fee and vitals first; with an
     * assistant at the desk the serial comes from the assistant.
     */
    const startFromChart = async ({ patient, repeat, draft }: Handoff) => {
      const gen = ++chartStart;
      if (draft) {
        const d = await latestDraft(doctorId, patient.id);
        if (gen !== chartStart) return;
        if (d) return openDraft(d);
      }
      visit.startFrom(repeat ? { patientId: patient.id, content: repeat } : null);
      let queue: QueueRow[] = [];
      let queueFailed = false;
      const [queueResult] = await Promise.all([
        chamberId
          ? api.listQueue(chamberId).then(
              (rows) => ({ ok: true as const, rows }),
              () => ({ ok: false as const, rows: [] as QueueRow[] })
            )
          : Promise.resolve({ ok: true as const, rows: [] as QueueRow[] }),
        chamberId ? refreshChamberDeskStatus(chamberId) : null,
      ]);
      queue = queueResult.rows;
      queueFailed = !queueResult.ok;
      // StrictMode (and a second chart click) can start this twice; only the latest run may open the patient.
      if (gen !== chartStart) return;
      if (queueFailed) {
        visit.open("patient");
        toast("Could not load today’s serial. Try again.", "err");
        return;
      }
      const row = queue.find((r) => r.patientId === patient.id && r.status !== "done" && r.status !== "skipped");
      if (row) selectPatient(row.patient ?? patient, row);
      else if (chamberId && doctorDoesOwnIntake(chamberId)) visit.openIntake(patient);
      else {
        visit.open("patient");
        toast(`${patient.name} has no serial today. Ask the assistant for one, or mark the assistant absent.`, "err");
      }
    };

    /**
     * Coming back to the Rx editor should keep the patient who was open.
     * A finished serial still reopens, so the doctor can print again.
     */
    const resumeVisit = async () => {
      const remembered = readOpenVisit(doctorId, chamberId);
      if (!remembered) {
        visit.open("patient");
        return;
      }
      const gen = ++chartStart;
      // Coming back while this patient's save is on its way: wait, so its draft is not offered.
      if (saveInFlight(remembered.patientId)) {
        await saveSettled(remembered.patientId);
        if (gen !== chartStart || visit.patient) return;
      }
      let patient: Patient | null = null;
      let offline = false;
      try {
        patient = await api.getPatient(remembered.patientId);
      } catch (e) {
        // No connection: carry on from this computer's copy, and remember the visit either way.
        offline = isNetworkError(e);
        patient = offline ? ((await latestDraft(doctorId, remembered.patientId))?.patient ?? localPatient(remembered.patientId)) : null;
      }
      if (gen !== chartStart) return;
      if (!patient) {
        if (!offline) forgetOpenVisit(doctorId);
        visit.open("patient");
        return;
      }
      let row: QueueRow | null = null;
      if (chamberId) {
        try {
          const queue = await api.listQueue(chamberId);
          row =
            queue.find((r) => r.patientId === patient!.id && r.status !== "done" && r.status !== "skipped") ??
            queue.find((r) => r.patientId === patient!.id) ??
            null;
        } catch {
          row = null;
        }
      }
      if (gen !== chartStart) return;
      selectPatient(row?.patient ?? patient, row);
    };

    const isSavedNow = () => !!visit.saved && visit.saved.snapshot === JSON.stringify(doc.toContent());

    const save = async (): Promise<SavedRx | null> => {
      if (visit.busy) return null;
      if (!visit.patient) {
        toast("Select the patient first", "err");
        visit.open("patient");
        return null;
      }
      if (doc.isEmpty) {
        toast("The prescription is empty", "err");
        return null;
      }
      if (isSavedNow()) return visit.saved;
      if (saveInFlight(visit.patient.id)) {
        toast(`${visit.patient.name}'s earlier prescription is still being saved. Try again in a moment.`, "err");
        return null;
      }
      // Everything is read now: the doctor may move to another visit while this save waits.
      const patient = visit.patient;
      const queueRow = visit.queueRow;
      const signChamberId = visit.chamberId || chamberId;
      const previousId = visit.saved?.id;
      const spot = drafts.spot();
      const previous = visit.saved ? (JSON.parse(visit.saved.snapshot) as typeof doc.content) : undefined;
      // A reason for a pair of drugs no longer prescribed is not kept.
      for (const k of staleInteractionOverrides(doc.content)) doc.setSpecialtyField(INTERACTION_SHEET, k, "");
      const content = doc.toContent();
      const left = () => drafts.padId !== spot.padId || drafts.isClosed;
      const showRx = (index?: number) => {
        if (!left()) ui.open("rx", "list", index);
      };
      const refuse = (text: string) => {
        toast(left() ? `${patient.name}'s prescription was not saved: ${text}` : text, "err");
        return null;
      };
      // Checked here for online and offline saves alike. Covers a draft or open pad written before a block.
      const limitProblem = () => {
        const { dropped } = allowedLines(content.rx);
        if (dropped.length) return `Blocked by the administrator: ${dropped.join(", ")}. Remove or replace to save.`;
        const features = getOrgPublicCached().features;
        const c = content;
        if (features.eyeGlass === false && c.specialty?.["eye-glass"]) return "Eye glass is locked by the administrator. Remove it to save.";
        const dentalWriting =
          !!c.specialty?.["dental-chart"] ||
          [c.cc, c.oe.findings, c.dx, c.plan].some((rows) => rows?.some((row) => "teeth" in row && Array.isArray(row.teeth) && row.teeth.length));
        if (features.dentalChart === false && dentalWriting) return "Dental chart is locked by the administrator. Remove it to save.";
        if (features.dietChart === false && (c.diet?.length || c.specialty?.["diet-goals"])) return "Diet chart is locked by the administrator. Remove it to save.";
        if (features.physiotherapy === false && c.physio?.length) return "Physiotherapy is locked by the administrator. Remove it to save.";
        return rxLimitProblem(content.rx);
      };
      visit.setBusy("save");
      try {
        if (limitProblem()) {
          // The limits may have been relaxed meanwhile.
          if (navigator.onLine !== false) await loadOrgPublic().catch(() => undefined);
          const problem = limitProblem();
          if (problem) {
            showRx();
            return refuse(problem);
          }
        }
        const alerts = rxAlerts(patient, content);
        const stop = blocking(alerts);
        if (stop.length) {
          const { treatment } = stop[0];
          if (treatment && !left()) ui.open("plan", "form:oncology-treatment", treatment.line);
          else showRx();
          return refuse(`${stop[0].message}. Remove the medicine or give a reason in ${treatment ? "Oncology treatment" : "Rx"}.`);
        }
        const warn = warnings(alerts);
        if (
          warn.length &&
          !(await getDialog().confirm(
            `Check before saving:\n\n${warn.map((w) => `• ${w.message}`).join("\n")}\n\nSave anyway?`,
            { title: "Check before saving", confirmText: "Save anyway" }
          ))
        ) {
          showRx();
          return null;
        }
        const noDose = content.rx.filter((l) => !l.dose.trim()).map((l) => l.brand);
        if (
          noDose.length &&
          !(await getDialog().confirm(`No dose for ${noDose.join(", ")}. Save anyway?`, {
            title: "Missing dose",
            confirmText: "Save anyway",
          }))
        ) {
          showRx(content.rx.findIndex((l) => !l.dose.trim()));
          return null;
        }
        if (!getOrgPublicCached().features.prescriptionSign) return refuse("Saving prescriptions is locked by the administrator");

        const hold = drafts.hold(content, patient, spot);
        let signed: Prescription | null = null;
        const done = () => (hold.left() ? `${patient.name}'s prescription saved.` : "Saved.");
        return await flySave({
          patientId: patient.id,
          patientName: patient.name,
          previousId,
          hold,
          pending: pendingPrescriptionSign,
          flushPending: flushPendingSign,
          isNetworkError,
          toast,
          alert: (text) => void getDialog().alert(text, { title: "Prescription not saved" }),
          sign: async () => {
            const rx = await api.signPrescription({
              ...signPayload(content, patient.id, signChamberId),
              ...(previousId ? { previousId } : {}),
            });
            signed = rx;
            return { id: rx.id, verifyCode: rx.verifyCode, shareToken: rx.shareToken, authoredOn: rx.authoredOn, snapshot: JSON.stringify(content) };
          },
          signOffline: () => finishOfflineSave({ content, patient, chamberId: signChamberId, queueRow, previousId }),
          recorded: async (saved, offline) => {
            if (!hold.left()) markQueueDoneLocal(visit);
            const rx: Prescription | null = signed ?? localRxForPatient(patient.id).find((r) => r.id === saved.id) ?? null;
            if (rx) justSaved.set(patient.id, { rx: { ...rx, content: rx.content ?? (content as unknown as Record<string, unknown>) }, previousId });
            try {
              content.rx.filter((l) => !fitsOneChild(patient.ageYears, l)).forEach(rememberDose);
              const lists = cachedDefaultProfile(signChamberId)?.config.body.sections ?? [];
              countUses(
                newUses(content, {
                  previous,
                  patient,
                  knownNotes: notesInSection,
                  customTitle: (id) => {
                    // An untitled section reads "Notes" on the pad (ProfileListCard.tsx).
                    const list = lists.find((s) => s.id === id);
                    return list && (list.title || "Notes");
                  },
                  formTexts: (c) => formTexts(c, SPECIALTY_FORMS),
                }),
              );
            } catch (e) {
              console.warn("Could not remember what was prescribed", e);
            }
            if (offline || !signed) {
              const where = hold.left() ? `${patient.name}'s prescription saved on this computer.` : "Saved on this computer.";
              toast(`${where} It will be sent when the connection returns. Verify code ${saved.verifyCode ?? "—"}.`, "ok");
              void flush();
              return;
            }
            const res: Prescription = signed;
            upsertLocalRx(res);
            if (previousId) markLocalRxSuperseded(previousId);
            if (queueRow) {
              try {
                await api.updateQueueStatus(queueRow.id, "done");
              } catch (qErr) {
                if (isNetworkError(qErr)) enqueueQueueDone(queueRow, patient.id, signChamberId);
              }
            }
            const fu = res.followUp;
            const fuText =
              fu?.status === "booked" && fu.date
                ? ` Follow-up booked for ${new Date(`${fu.date}T00:00:00`).toLocaleDateString([], { day: "numeric", month: "short" })}.`
                : fu?.status === "cancelled"
                  ? " Follow-up cancelled."
                  : "";
            toast(`${done()} Verify code ${res.verifyCode ?? "—"}.${fuText}`, "ok");
            void flush();
          },
        });
      } catch (e) {
        return refuse(errText(e, "Could not save. Check the internet connection and try again."));
      } finally {
        visit.setBusy(null);
      }
    };

    const printChamberId = visit.chamberId || chamberId;
    const printChamber = session?.chambers.find((c) => c.id === printChamberId) ?? chamber;
    const sheet = (saved: SavedRx | null) =>
      printData({
        content: doc.toContent(),
        patient: visit.patient,
        doctor,
        chamber: printChamber,
        queueRow: visit.queueRow,
        saved,
        locale,
      });

    const printLayout = async (choice?: PrintChoice) =>
      choice ? tweakedConfig(choice.cfg, choice.tweaks) : profileConfig(printChamberId, printChamber?.paperDefault);

    const print = async (saved: SavedRx | null, choice?: PrintChoice) => {
      if (!getOrgPublicCached().features.print) {
        toast("Printing is locked by the administrator", "err");
        return;
      }
      try {
        // Read before waiting, so the sheet is of the visit that was saved.
        const data = sheet(saved);
        await printWithProfile(await printLayout(choice), data, { once: choice?.tweaks.once });
      } catch (e) {
        toast(errText(e, "Print failed"), "err");
      }
    };

    const saveAndPrint = async (choice?: PrintChoice) => {
      const saved = await save();
      if (saved) {
        visit.close();
        await print(saved, choice);
      }
    };

    /** Saves the prescription, then downloads it as a PDF: the file carries the verify code, like the printed one. */
    const savePdf = async (choice?: PrintChoice) => {
      if (!getOrgPublicCached().features.print) {
        toast("Printing is locked by the administrator", "err");
        return;
      }
      const saved = await save();
      if (!saved) return;
      visit.setBusy("pdf");
      try {
        const data = sheet(saved);
        await downloadPdf(await printLayout(choice), data, `${visit.patient?.name ?? "Prescription"} ${todayIso()}`, choice?.tweaks.once);
        toast("PDF saved to your downloads", "ok");
      } catch (e) {
        toast(isNetworkError(e) ? "The prescription is saved. A PDF needs the internet: try again when the connection returns, or print now." : errText(e, "The PDF could not be made"), "err");
      } finally {
        visit.setBusy(null);
      }
    };

    const sendSms = async (phone: string) => {
      const to = phone.trim();
      if (!to) {
        toast("Enter the patient's mobile number", "err");
        return false;
      }
      if (!getOrgPublicCached().features.share) {
        toast("Sending is locked by the administrator", "err");
        return false;
      }
      const saved = await save();
      if (!saved) return false;
      visit.setBusy("sms");
      try {
        if (pendingPrescriptionSign(saved.id)) {
          await flush();
          if (pendingPrescriptionSign(saved.id)) {
            toast("Saved on this computer. Send the SMS after the connection returns.", "err");
            return false;
          }
        }
        await api.sharePrescription(saved.id, { channel: "sms", phone: to });
        toast(`SMS sent to ${to}`, "ok");
        return true;
      } catch (e) {
        toast(
          isNetworkError(e)
            ? "Saved. SMS needs the internet. Try again when the connection returns."
            : errText(e, "SMS could not be sent"),
          "err"
        );
        return false;
      } finally {
        visit.setBusy(null);
      }
    };

    /** Puts back the unsaved prescription found for this patient. */
    const restoreDraft = () => {
      const d = drafts.offer;
      if (d) writeDraft(d, "Unsaved prescription restored");
    };

    const discardDraft = async () => {
      const d = drafts.offer;
      if (!d) return;
      if (d.kept && !(await getDialog().confirm(`Delete the saved draft for ${d.patient.name}?`, { title: "Delete draft", confirmText: "Delete", danger: true }))) return;
      drafts.discard(d.id);
    };

    return { startFromChart, resumeVisit, leaveOpenVisit, selectPatient, newPrescription, blankPrescription, saveDraft, openDraft, repeatLast, repeatPast, save, print, saveAndPrint, savePdf, sendSms, sheet, isSavedNow, restoreDraft, discardDraft };
  }, [doc, ui, visit, drafts, doctorId, chamberId, chamber, doctor, session, toast, locale]);
}
