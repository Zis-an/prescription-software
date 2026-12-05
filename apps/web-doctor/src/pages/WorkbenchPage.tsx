import { useCallback, useEffect, useState } from "react";
import * as api from "../api/client";
import type { MedicineHit, Patient, QueueRow, RxLineDraft } from "../api/types";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { openExternal } from "../lib/desktop";
import { enqueue, flush, isNetworkError } from "../sync/engine";

function newLine(hit?: MedicineHit): RxLineDraft {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    medicineId: hit?.medicineId,
    brand: hit?.brand || "",
    generic: hit?.generic || "",
    strength: hit?.strength || "",
    dose: hit?.strength ? "1" : "1",
    frequency: "OD",
    durationDays: 5,
    instruction: "After food",
  };
}

export function WorkbenchPage() {
  const { session } = useAuth();
  const { toast } = useToast();
  const chamberId = session?.activeChamberId || "";

  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [selected, setSelected] = useState<QueueRow | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [complaint, setComplaint] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [advice, setAdvice] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [lines, setLines] = useState<RxLineDraft[]>([]);
  const [drugQ, setDrugQ] = useState("");
  const [hits, setHits] = useState<MedicineHit[]>([]);
  const [signing, setSigning] = useState(false);
  const [lastShare, setLastShare] = useState<{ url: string; code?: string } | null>(null);

  const refreshQueue = useCallback(async () => {
    if (!chamberId) {
      setQueue([]);
      return;
    }
    try {
      const rows = await api.listQueue(chamberId);
      setQueue(rows);
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Queue load failed", "err");
    }
  }, [chamberId, toast]);

  useEffect(() => {
    void refreshQueue();
  }, [refreshQueue]);

  useEffect(() => {
    if (!drugQ.trim()) {
      setHits([]);
      return;
    }
    const t = window.setTimeout(() => {
      api
        .searchMedicines(drugQ.trim())
        .then(setHits)
        .catch(() => setHits([]));
    }, 220);
    return () => window.clearTimeout(t);
  }, [drugQ]);

  async function selectRow(row: QueueRow) {
    setSelected(row);
    setLastShare(null);
    setComplaint("");
    setDiagnosis("");
    setAdvice("");
    setFollowUp("");
    setLines([]);
    setDrugQ("");
    setHits([]);
    try {
      const p = row.patient || (await api.getPatient(row.patientId));
      setPatient(p);
      if (row.status === "WAITING") {
        await api.updateQueueStatus(row.id, "IN_CONSULT");
        await refreshQueue();
      }
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Patient load failed", "err");
    }
  }

  function addHit(hit: MedicineHit) {
    setLines((prev) => [...prev, newLine(hit)]);
    setDrugQ("");
    setHits([]);
  }

  async function onSign() {
    if (!patient || !chamberId) {
      toast("Select a queue patient first", "err");
      return;
    }
    if (!lines.length) {
      toast("Add at least one medicine", "err");
      return;
    }
    setSigning(true);
    const linePayload = lines.map((l) => ({
      medicineId: l.medicineId,
      brand: l.brand,
      generic: l.generic,
      strength: l.strength,
      dose: l.dose,
      frequency: l.frequency,
      duration: `${l.durationDays} days`,
      instructions: l.instruction,
    }));
    try {
      const rx = await api.signPrescription({
        patientId: patient.id,
        chamberId,
        chiefComplaint: complaint,
        diagnosis,
        advice,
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
      const url = rx.shareToken ? api.patientShareUrl(rx.shareToken) : "";
      setLastShare({ url, code: rx.verifyCode });
      toast(`Signed · verify ${rx.verifyCode || "—"}`, "ok");
      await refreshQueue();
      void flush();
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
      enqueue("patient.upsert", {
        id: patient.id,
        name: patient.name,
        nameBn: patient.nameBn,
        phone: patient.phone,
        ageYears: patient.ageYears,
        sex: patient.sex,
        allergies: patient.allergies || [],
        conditions: patient.conditions || [],
        updatedAt: now,
      });
      enqueue("prescription.sign", {
        id: rxId,
        patientId: patient.id,
        chamberId,
        chiefComplaint: complaint,
        diagnosis,
        advice,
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
      setLastShare({
        url: api.patientShareUrl(shareToken),
        code: verifyCode,
      });
      toast("Server unreachable — signed into sync outbox", "err");
      void flush();
    } finally {
      setSigning(false);
    }
  }

  async function onShare() {
    if (!lastShare?.url || !selected) return;
    try {
      const signed = await api.prescriptionsForPatient(patient!.id);
      const latest = signed[0];
      if (latest?.id) {
        await api.sharePrescription(latest.id, {
          channel: "sms",
          phone: patient?.phone,
        });
      }
      toast("Share requested (dry-run until SMS credentials)", "ok");
      await openExternal(lastShare.url);
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Share failed", "err");
    }
  }

  return (
    <div className="workbench">
      <aside className="panel">
        <h2>Today&apos;s queue</h2>
        {!chamberId ? (
          <p className="muted">No chamber on session.</p>
        ) : queue.length === 0 ? (
          <p className="muted">No patients waiting. Register via Assistant panel.</p>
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
        <div className="actions-row">
          <button className="btn btn-secondary" type="button" onClick={() => void refreshQueue()}>
            Refresh
          </button>
        </div>
      </aside>

      <section className="panel">
        <h2>Prescription</h2>
        <div className="banner">
          React workbench — JWT sign path. Full pad print / Phase A–D speed UI remains on the HTML
          prototype until those screens are ported.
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
          <p className="muted">Select a patient from the queue to prescribe.</p>
        )}

        <div className="rx-grid">
          <label className="field">
            <span>Chief complaint</span>
            <input value={complaint} onChange={(e) => setComplaint(e.target.value)} />
          </label>
          <label className="field">
            <span>Diagnosis</span>
            <input value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
          </label>

          <div>
            <label className="field">
              <span>Add medicine (DGDA ranked search)</span>
              <input
                value={drugQ}
                onChange={(e) => setDrugQ(e.target.value)}
                placeholder="Brand or generic…"
                disabled={!patient}
              />
            </label>
            {hits.length > 0 && (
              <ul className="search-results">
                {hits.map((h) => (
                  <li key={h.medicineId}>
                    <button type="button" onClick={() => addHit(h)}>
                      <strong>{h.brand}</strong> · {h.generic} {h.strength}{" "}
                      <span className="muted">({h.form})</span>
                    </button>
                  </li>
                ))}
              </ul>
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
                </div>
                <input
                  aria-label="Dose"
                  value={line.dose}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l) => (l.key === line.key ? { ...l, dose: e.target.value } : l))
                    )
                  }
                />
                <select
                  aria-label="Frequency"
                  value={line.frequency}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l) =>
                        l.key === line.key ? { ...l, frequency: e.target.value } : l
                      )
                    )
                  }
                >
                  {["OD", "BD", "TDS", "QDS", "HS", "STAT"].map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  aria-label="Days"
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
                  className="btn btn-ghost"
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <label className="field">
            <span>Advice</span>
            <textarea rows={2} value={advice} onChange={(e) => setAdvice(e.target.value)} />
          </label>
          <label className="field">
            <span>Follow-up date</span>
            <input type="date" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
          </label>

          <div className="actions-row">
            <button
              className="btn"
              type="button"
              disabled={!patient || signing}
              onClick={() => void onSign()}
            >
              {signing ? "Signing…" : "Sign prescription"}
            </button>
            {lastShare?.url ? (
              <button className="btn btn-secondary" type="button" onClick={() => void onShare()}>
                Share / open patient link
              </button>
            ) : null}
          </div>

          {lastShare ? (
            <p className="muted small">
              Verify code <kbd>{lastShare.code || "—"}</kbd>
              {lastShare.url ? (
                <>
                  {" "}
                  · <a href={lastShare.url}>{lastShare.url}</a>
                </>
              ) : null}
            </p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
