import { useEffect, useState } from "react";
import {
  acknowledgeConflict,
  clearConflicts,
  listConflicts,
  subscribe,
} from "../sync/engine";

export function ConflictPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [rows, setRows] = useState(() => listConflicts());

  useEffect(() => {
    if (!open) return;
    setRows(listConflicts());
    return subscribe(() => setRows(listConflicts()));
  }, [open]);

  if (!open) return null;

  return (
    <div className="wb-overlay" role="dialog" aria-modal="true" aria-label="Sync conflicts">
      <div className="wb-overlay-card">
        <div className="actions-row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Sync conflicts</h2>
          <button className="btn btn-ghost" type="button" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="muted small">
          Server-wins and dead-letter notes from push/pull. Acknowledge after reviewing. Admin can
          also inspect sync.* audit rows.
        </p>
        {rows.length === 0 ? (
          <p className="muted">No conflict notes.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Entity</th>
                <th>Resolution</th>
                <th>Reason</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => {
                const id = String(c.opId || c.entityId || i);
                return (
                  <tr key={`${id}-${i}`}>
                    <td className="small">{String(c.seenAt || "—").slice(0, 19)}</td>
                    <td>
                      {String(c.entityType || "—")}{" "}
                      <code className="small">{String(c.entityId || c.opId || "").slice(0, 8)}</code>
                    </td>
                    <td>
                      <strong>{String(c.resolution || "—")}</strong>
                    </td>
                    <td className="small">{String(c.reason || "")}</td>
                    <td>
                      <button
                        className="btn btn-ghost"
                        type="button"
                        onClick={() => acknowledgeConflict(id)}
                      >
                        Ack
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <div className="actions-row">
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => {
              clearConflicts();
              setRows([]);
            }}
            disabled={!rows.length}
          >
            Clear all
          </button>
        </div>
      </div>
    </div>
  );
}
