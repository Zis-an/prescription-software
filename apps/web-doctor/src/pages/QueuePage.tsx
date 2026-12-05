import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as api from "../api/client";
import type { QueueRow } from "../api/types";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";

export function QueuePage() {
  const { session } = useAuth();
  const { toast } = useToast();
  const chamberId = session?.activeChamberId || "";
  const [rows, setRows] = useState<QueueRow[]>([]);

  const load = useCallback(async () => {
    if (!chamberId) {
      setRows([]);
      return;
    }
    try {
      setRows(await api.listQueue(chamberId));
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Queue failed", "err");
    }
  }, [chamberId, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="panel">
      <div className="actions-row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Chamber queue</h2>
        <button className="btn btn-secondary" type="button" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>Serial</th>
            <th>Patient</th>
            <th>Status</th>
            <th>Check-in</th>
            <th>Fee</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>#{r.serial}</td>
              <td>{r.patient?.name || r.patientId}</td>
              <td>{r.status}</td>
              <td>{r.checkedInAt}</td>
              <td>{r.feeBdt != null ? `৳${r.feeBdt}` : "—"}</td>
              <td>
                <Link to="/workbench">Open workbench</Link>
              </td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={6} className="muted">
                {chamberId
                  ? "Empty queue for this chamber."
                  : "No chamber selected — pick one in the header, then refresh."}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
