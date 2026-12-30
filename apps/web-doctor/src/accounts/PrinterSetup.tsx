import { useEffect, useState } from "react";
import {
  canBluetooth,
  connectPrinter,
  connectedPrinter,
  disconnectPrinter,
  getPrinter,
  isAndroid,
  onPrinterChange,
  setPrinter,
  type Paper,
  type PrinterSettings,
  type PrintMethod,
} from "../../../shared/pos-printer.mjs";
import "./accounts.css";

const PAPERS: Record<Paper, string> = { "80": "80 mm roll", "58": "58 mm roll", a4: "Normal paper" };

/** Which printer this device sends receipts to, and its paper. Remembered on this device. */
export function PrinterSetup({ onChange }: { onChange?: (s: PrinterSettings) => void }) {
  const [set, setSet] = useState(getPrinter);
  const [name, setName] = useState(connectedPrinter);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => onPrinterChange(() => setName(connectedPrinter())), []);

  const change = (c: Partial<PrinterSettings>) => {
    const next = setPrinter(c);
    setSet(next);
    setError("");
    onChange?.(next);
  };

  const connect = async (choose: boolean) => {
    setBusy(true);
    setError("");
    try {
      await connectPrinter({ choose });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect to the printer");
    }
    setBusy(false);
  };

  const direct = set.method !== "system";
  const how = set.method === "bluetooth" ? (name ?? "Bluetooth, not connected") : set.method === "rawbt" ? "RawBT app" : "this computer's printer";
  return (
    <details className="prn">
      <summary>
        Printer: {how}, {PAPERS[set.paper].toLowerCase()}
      </summary>
      <div className="prn-body">
        <label>
          Print with
          {/* A direct printer takes roll paper only. */}
          <select value={set.method} onChange={(e) => change({ method: e.target.value as PrintMethod, ...(e.target.value !== "system" && set.paper === "a4" ? { paper: "80" } : {}) })}>
            <option value="system">This computer's printer</option>
            <option value="bluetooth" disabled={!canBluetooth()}>
              Bluetooth printer{canBluetooth() ? "" : " (needs Chrome or Edge)"}
            </option>
            {(isAndroid() || set.method === "rawbt") && <option value="rawbt">RawBT app (Android)</option>}
          </select>
        </label>
        <label>
          Paper
          <select value={set.paper} onChange={(e) => change({ paper: e.target.value as Paper })}>
            {(Object.keys(PAPERS) as Paper[]).sort((a, b) => Number(b === "80") - Number(a === "80")).map((p) => (
              <option key={p} value={p} disabled={p === "a4" && direct}>
                {PAPERS[p]}
              </option>
            ))}
          </select>
        </label>
        {set.method === "bluetooth" && (
          <>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void connect(!!name)}>
              {busy ? "Connecting…" : name ? "Another printer" : "Connect"}
            </button>
            {name && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={disconnectPrinter}>
                Disconnect
              </button>
            )}
            <label className="prn-slow">
              <input type="checkbox" checked={set.slow} onChange={(e) => change({ slow: e.target.checked })} />
              Print slowly (if receipts come out broken)
            </label>
          </>
        )}
        {error && (
          <p className="prn-err" role="alert">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
