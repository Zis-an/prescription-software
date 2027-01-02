/** Desktop assistant visit-fee POS. Hidden in the browser panel. */

import { printSlip, readyPrinter } from "../../shared/pos-printer.mjs";
import { loadDesign, storedReceiptLines } from "../../shared/receipt.mjs";
import { parseFee, tillFee } from "./desk-rules.js";
import { mountPrinterSetup } from "./printer-setup.js";

function isElectronShell() {
  return !!window.clinicalOSDesktop;
}

function money(n) {
  return `৳${Number(n || 0).toLocaleString("en-BD")}`;
}

/** Cash handed over may be more than the largest fee. */
function parseCash(raw) {
  const text = String(raw ?? "").trim();
  return /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : null;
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

  const state = { desk: null, doctorId: "", picked: null, busy: false, ask: 0 };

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
    const fee = parseFee(els.fee?.value);
    const tendered = parseCash(els.tendered?.value);
    if (!els.change) return;
    if (fee === null || tendered === null || tendered < fee) {
      els.change.textContent = "—";
      return;
    }
    els.change.textContent = money(tendered - fee);
  }

  function paintButtons() {
    const row = state.picked;
    const desk = state.desk;
    if (els.collect) els.collect.disabled = state.busy || !desk?.canCollect || !row || row.paid || row.status === "skipped";
    if (els.close) els.close.disabled = state.busy || !desk || !!desk.dayClosed || desk.manager !== "ASSISTANT" || features().dayClose === false;
  }

  /** `keep`: the same unpaid visit after a background reload, so amounts typed by hand stay. */
  function pick(row, keep = false) {
    const before = state.picked;
    const usual = tillFee(before);
    const typedFee = keep && els.fee && els.fee.value !== usual ? els.fee.value : null;
    const typedCash = keep && els.tendered && els.tendered.value !== usual ? els.tendered.value : null;
    state.picked = row;
    if (els.patient) els.patient.textContent = row ? `#${row.serial} · ${row.patient.name}` : t(getLocale(), "posPick");
    if (els.fee) els.fee.value = typedFee ?? tillFee(row);
    if (els.tendered) els.tendered.value = typedCash ?? (row && !row.paid ? tillFee(row) : "");
    paintButtons();
    if (els.collect) {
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

  /** Another chamber or doctor is chosen: the old desk must not take money for it. */
  function dropDesk() {
    state.desk = null;
    if (els.queue) els.queue.innerHTML = "";
    if (els.totals) els.totals.textContent = "—";
    pick(null);
  }

  async function refresh() {
    const chamberId = getChamberId();
    const ask = ++state.ask;
    if (state.desk && (state.desk.chamber?.id !== chamberId || (state.doctorId && state.desk.doctorId !== state.doctorId))) dropDesk();
    if (!chamberId || !card) return;
    if (features().visitFees === false) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    try {
      const settings = await api(`/visit-fees/settings?chamberId=${encodeURIComponent(chamberId)}`);
      if (ask !== state.ask) return; // a newer load is on its way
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
        } else {
          state.doctorId = "";
        }
      }
      const q = new URLSearchParams({ chamberId });
      if (state.doctorId) q.set("doctorId", state.doctorId);
      const desk = await api(`/visit-fees/desk?${q}`);
      if (ask !== state.ask) return;
      state.desk = desk;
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
      const keep = state.picked && state.desk.queue.find((r) => r.queueItemId === state.picked.queueItemId);
      pick(keep || state.desk.queue.find((r) => !r.paid) || state.desk.queue[0] || null, !!keep && !keep.paid && !state.picked.paid);
    } catch (ex) {
      if (ask !== state.ask) return;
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
    const feeBdt = parseFee(els.fee.value);
    const tenderedBdt = parseCash(els.tendered.value);
    if (feeBdt === null || tenderedBdt === null) {
      alert(t(getLocale(), feeBdt === null ? "feeWrong" : "cashWrong"));
      (feeBdt === null ? els.fee : els.tendered).focus();
      return;
    }
    // Read at the click: connecting the printer can take a while.
    const body = {
      chamberId,
      queueItemId: state.picked.queueItemId,
      doctorId: state.doctorId || undefined,
      feeBdt,
      tenderedBdt,
    };
    state.busy = true;
    paintButtons();
    await readyPrinter();
    try {
      const receipt = await api("/visit-fees/collect", {
        method: "POST",
        body: JSON.stringify(body),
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
      paintButtons();
    }
  });
  els.close?.addEventListener("click", async () => {
    const chamberId = getChamberId();
    if (!chamberId || state.busy) return;
    if (!confirm(t(getLocale(), "posCloseConfirm"))) return;
    state.busy = true;
    paintButtons();
    try {
      await api("/visit-fees/day-close", {
        method: "POST",
        // The day on screen, also when midnight has passed since it loaded.
        body: JSON.stringify({ chamberId, doctorId: state.doctorId || undefined, day: state.desk?.day || undefined }),
      });
      await refresh();
    } catch (ex) {
      alert(ex instanceof Error ? ex.message : "Could not close day");
    } finally {
      state.busy = false;
      paintButtons();
    }
  });

  return { refresh, relabel: paintPrinter };
}
