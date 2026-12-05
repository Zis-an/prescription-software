import { useEffect, useState } from "react";
import * as api from "../api/client";
import type { Patient } from "../api/types";
import { useToast } from "../lib/toast";

export function PatientsPage() {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setLoading(true);
      api
        .searchPatients(q.trim())
        .then(setRows)
        .catch((ex) => toast(ex instanceof Error ? ex.message : "Search failed", "err"))
        .finally(() => setLoading(false));
    }, 200);
    return () => window.clearTimeout(t);
  }, [q, toast]);

  return (
    <div className="panel">
      <h2>Patients</h2>
      <label className="field" style={{ maxWidth: 420, marginBottom: 16 }}>
        <span>Search by name or phone</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Start typing…" />
      </label>
      {loading ? <p className="muted">Searching…</p> : null}
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Age / sex</th>
            <th>Phone</th>
            <th>Allergies</th>
            <th>Last visit</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>
                {p.ageYears ?? "—"} / {p.sex || "—"}
              </td>
              <td>{p.phone || "—"}</td>
              <td>{p.allergies?.join(", ") || "—"}</td>
              <td>{p.lastVisit || "—"}</td>
            </tr>
          ))}
          {!loading && rows.length === 0 ? (
            <tr>
              <td colSpan={5} className="muted">
                No patients found.
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
