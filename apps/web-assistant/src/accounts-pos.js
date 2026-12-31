/** Desktop assistant visit-fee POS. Hidden in the browser panel. */

import { printSlip, readyPrinter } from "../../shared/pos-printer.mjs";
import { loadDesign, storedReceiptLines } from "../../shared/receipt.mjs";
import { mountPrinterSetup } from "./printer-setup.js";

function isElectronShell() {
  return !!window.clinicalOSDesktop;
}

function money(n) {
  return `৳${Number(n || 0).toLocaleString("en-BD")}`;
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function mountAssistantAccounts({ api, getChamberId, getLocale, t, features = () => ({}) }) {
  const card = document.getElementById("accounts-pos");
  if (!card) return { refresh: async () => {} };
  const printReceipt = async (row) => printSlip(storedReceiptLines(row, {}, await loadDesign(api, row.chamberId, row.doctorId)), row.invoiceNo);
  if (!isElectronShell()) {
    card.hidden = true;
    return { refresh: async () => {} };
  }

  const printer = document.getElementById("pos-printer");
  const paintPrinter = printer ? mountPrinterSetup(printer, (key) => t(getLocale(), key)) : () => {};

  const state = { desk: null, doctorId: "", picked: null, busy: false };

  const els = {
    banner: document.getElementById("pos-banner"),
    doctor: document.getElementById("pos-doctor"),
    queue: document.getElementById("pos-queue"),
    fee: document.getElementById("pos-fee"),
    tendered: document.getElementById("pos-tendered"),
    change: document.getElementById("pos-change"),
    collect: document.getElementById("pos-collect"),
    close: document.getElementById("pos-close"),
    totals: document.getElementById("pos-totals"),
    patient: document.getElementById("pos-patient"),
  };

  function paintChange() {
    const fee = Number(els.fee?.value);
    const tendered = Number(els.tendered?.value);
    if (!els.change) return;
    if (!Number.isFinite(fee) || !Number.isFinite(tendered) || tendered < fee) {
      els.change.textContent = "—";
      return;
    }
    els.change.textContent = money(tendered - fee);
  }

  function pick(row) {
    state.picked = row;
    if (els.patient) els.patient.textContent = row ? `#${row.serial} · ${row.patient.name}` : t(getLocale(), "posPick");
    if (els.fee) els.fee.value = String(row?.feeBdt ?? 0);
    if (els.tendered) els.tendered.value = row && !row.paid ? String(row.feeBdt ?? 0) : "";
    if (els.collect) {
      const skipped = row?.status === "skipped";
      els.collect.disabled = state.busy || !state.desk?.canCollect || !row || row.paid || skipped;
      els.collect.textContent = row?.paid
        ? t(getLocale(), "posPaid")
        : t(getLocale(), "posCollect");
    }
    paintChange();
    renderQueue();
  }

  function renderQueue() {
    if (!els.queue || !state.desk) return;
    els.queue.innerHTML = state.desk.queue
      .map(
        (r) => `<tr class="${state.picked?.queueItemId === r.queueItemId ? "is-on" : ""}">
        <td>${esc(r.serial)}</td>
        <td>${esc(r.patient.name)}</td>
        <td>${money(r.feeBdt)}</td>
        <td>${r.paid ? esc(r.invoiceNo) : esc(t(getLocale(), "posUnpaid"))}</td>
        <td><button type="button" class="secondary" data-qid="${esc(r.queueItemId)}">${esc(t(getLocale(), "posOpen"))}</button>
        ${r.paid && r.receiptId ? `<button type="button" class="secondary" data-reprint="${esc(r.receiptId)}">Print</button>` : ""}</td>
      </tr>`,
      )
      .join("");
    els.queue.querySelectorAll("button[data-qid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const row = state.desk.queue.find((q) => q.queueItemId === btn.dataset.qid);
        if (row) pick(row);
      });
    });
    els.queue.querySelectorAll("button[data-reprint]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          // At the click: the browser opens its printer list only then.
          await readyPrinter();
          const rec = await api(`/visit-fees/receipts/${encodeURIComponent(btn.dataset.reprint)}`);
          await printReceipt(rec);
        } catch (ex) {
          alert(ex instanceof Error ? ex.message : "Could not print invoice");
        }
      });
    });
  }

  async function refresh() {
    const chamberId = getChamberId();
    if (!chamberId || !card) return;
    if (features().visitFees === false) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    try {
      const settings = await api(`/visit-fees/settings?chamberId=${encodeURIComponent(chamberId)}`);
      const doctors = settings.doctors || [];
      if (els.doctor) {
        els.doctor.innerHTML = doctors
          .map((d) => `<option value="${esc(d.doctorId)}">${esc(d.doctorName)}</option>`)
          .join("");
        if (state.doctorId && doctors.some((d) => d.doctorId === state.doctorId)) {
          els.doctor.value = state.doctorId;
        } else if (doctors[0]) {
          state.doctorId = doctors[0].doctorId;
          els.doctor.value = state.doctorId;
        }
      }
      const q = new URLSearchParams({ chamberId });
      if (state.doctorId) q.set("doctorId", state.doctorId);
      state.desk = await api(`/visit-fees/desk?${q}`);
      const manager = state.desk.manager;
      if (els.banner) {
        if (state.desk.dayClosed) {
          els.banner.textContent = t(getLocale(), "posDayClosed");
        } else if (manager !== "ASSISTANT") {
          els.banner.textContent = t(getLocale(), "posDoctorCollects");
        } else {
          els.banner.textContent = t(getLocale(), "posAssistantCollects");
        }
      }
      if (els.totals) {
        els.totals.textContent = `${state.desk.totals.receiptCount} · ${money(state.desk.totals.feeTotalBdt)}`;
      }
      if (els.close) els.close.disabled = state.busy || !!state.desk.dayClosed || manager !== "ASSISTANT" || features().dayClose === false;
      const keep = state.picked && state.desk.queue.find((r) => r.queueItemId === state.picked.queueItemId);
      pick(keep || state.desk.queue.find((r) => !r.paid) || state.desk.queue[0] || null);
    } catch (ex) {
      if (els.banner) els.banner.textContent = ex instanceof Error ? ex.message : "Accounts unavailable";
    }
  }

  els.fee?.addEventListener("input", paintChange);
  els.tendered?.addEventListener("input", paintChange);
  els.doctor?.addEventListener("change", () => {
    state.doctorId = els.doctor.value;
    void refresh();
  });
  els.collect?.addEventListener("click", async () => {
    const chamberId = getChamberId();
    if (!chamberId || !state.picked || state.busy) return;
    state.busy = true;
    if (els.collect) els.collect.disabled = true;
    await readyPrinter();
    try {
      const receipt = await api("/visit-fees/collect", {
        method: "POST",
        body: JSON.stringify({
          chamberId,
          queueItemId: state.picked.queueItemId,
          doctorId: state.doctorId || undefined,
          feeBdt: Number(els.fee.value),
          tenderedBdt: Number(els.tendered.value),
        }),
      });
      try {
        await printReceipt(receipt);
      } catch (printErr) {
        alert(
          `Invoice ${receipt.invoiceNo} saved. Print failed: ${
            printErr instanceof Error ? printErr.message : "unknown error"
          }`,
        );
      }
      await refresh();
    } catch (ex) {
      alert(ex instanceof Error ? ex.message : "Could not collect fee");
    } finally {
      state.busy = false;
      if (els.collect) els.collect.disabled = !state.desk?.canCollect || !state.picked || state.picked.paid;
    }
  });
  els.close?.addEventListener("click", async () => {
    const chamberId = getChamberId();
    if (!chamberId || state.busy) return;
    if (!confirm(t(getLocale(), "posCloseConfirm"))) return;
    state.busy = true;
    try {
      await api("/visit-fees/day-close", {
        method: "POST",
        body: JSON.stringify({ chamberId, doctorId: state.doctorId || undefined }),
      });
      await refresh();
    } catch (ex) {
      alert(ex instanceof Error ? ex.message : "Could not close day");
    } finally {
      state.busy = false;
    }
  });

  return { refresh, relabel: paintPrinter };
}
