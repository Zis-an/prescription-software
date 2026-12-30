const JOURNEY = ["LEAD", "DEMO", "TRIAL", "CONFIRMED", "REGULAR", "IRREGULAR", "CHURNED", "WON_BACK"];

const STATUS_LABEL = {
  LEAD: "Lead",
  DEMO: "Demo",
  TRIAL: "Trial",
  CONFIRMED: "Confirmed",
  REGULAR: "Regular",
  IRREGULAR: "Irregular",
  CHURNED: "Churned",
  WON_BACK: "Won back",
};

const STATUS_HELP = {
  LEAD: "Name came in. Call and book a demo.",
  DEMO: "Demo is booked or done. Offer a trial.",
  TRIAL: "Trial is running. Call on days 2, 7, and 12.",
  CONFIRMED: "First payment is in. Setup and training.",
  REGULAR: "Wrote prescriptions on 8 or more of the last 14 days.",
  IRREGULAR: "Active on 1 to 7 of those days. Call center checks in.",
  CHURNED: "No use for 30 days, or unpaid 15 days after expiry.",
  WON_BACK: "The clinic started again after churn.",
};

const ROLE_LABEL = {
  SALES: "Sales",
  AGENT: "Agent",
  CALL_CENTER: "Call center",
  SUPPORT: "Support",
  ANALYTICS: "Analytics",
  BILLING: "Billing",
};

const ROLE_HELP = {
  SALES: "Adds leads, books demos, and follows trials. A sales manager sees every lead.",
  AGENT: "Brings clinics with a referral code and sees only those clinics and commission.",
  CALL_CENTER: "Works today's call list and writes the call result and follow-up date.",
  SUPPORT: "Opens tickets for login help, setup, and training.",
  ANALYTICS: "Sees totals only. No patient names or clinic contact lists.",
  BILLING: "Checks subscriptions and confirms payments. Plan prices stay with Super admin.",
};

const ROLE_VIEWS = {
  SUPER_ADMIN: ["dashboard", "company-work", "company-calls", "company-tickets", "company-billing", "company-analytics", "company-staff"],
  ADMIN: ["dashboard", "company-work", "company-calls", "company-tickets", "company-billing", "company-analytics", "company-staff"],
  SALES: ["dashboard", "company-work", "company-calls"],
  AGENT: ["dashboard", "company-work"],
  CALL_CENTER: ["dashboard", "company-calls", "company-work"],
  SUPPORT: ["dashboard", "company-tickets", "company-work"],
  ANALYTICS: ["dashboard", "company-analytics"],
  BILLING: ["dashboard", "company-billing", "company-work"],
};

export const COMPANY_ROLES = ["SALES", "AGENT", "CALL_CENTER", "SUPPORT", "ANALYTICS", "BILLING"];

const workUi = { q: "", status: "" };
const callsUi = { q: "" };
const ticketsUi = { q: "" };
const staffUi = { q: "" };
const billingUi = { q: "" };

function matchesText(q, ...parts) {
  if (!q) return true;
  return parts.join(" ").toLowerCase().includes(q.toLowerCase());
}

function nextHtml(items) {
  if (!items.length) {
    return `<section class="dash-next"><h3>Do this next</h3><p class="dash-next-empty muted">Nothing urgent. Use the left menu for other work.</p></section>`;
  }
  return `<section class="dash-next">
    <h3>Do this next</h3>
    <div class="dash-next-list">
      ${items
        .map(
          (item) => `<div class="dash-next-item">
            <div>
              <strong>${item.title}</strong>
              <p class="muted small">${item.detail}</p>
            </div>
            <button type="button" class="dash-jump" data-jump="${item.view}">Open page</button>
          </div>`
        )
        .join("")}
    </div>
  </section>`;
}

export function isCompanyRole(role) {
  return COMPANY_ROLES.includes(role);
}

export function companyViewsFor(user) {
  if (!user) return [];
  if (user.role === "ADMIN" && user.clinicId) return [];
  return ROLE_VIEWS[user.role] || [];
}

function statusLabel(status) {
  return STATUS_LABEL[status] || status || "—";
}

function statusPill(status) {
  const s = String(status || "");
  const cls =
    s === "REGULAR" || s === "CONFIRMED" || s === "WON_BACK" || s === "ACTIVE" || s === "PAID" || s === "RESOLVED"
      ? "ok"
      : s === "LEAD" || s === "DEMO" || s === "TRIAL" || s === "PENDING" || s === "OPEN" || s === "IN_PROGRESS"
        ? "warn"
        : s === "CHURNED" || s === "IRREGULAR" || s === "PAST_DUE" || s === "CANCELLED"
          ? "bad"
          : "";
  const label =
    STATUS_LABEL[s] ||
    { ACTIVE: "Active", PENDING: "Waiting for payment", PAST_DUE: "Past due", CANCELLED: "Cancelled", PAID: "Paid", OPEN: "Open", IN_PROGRESS: "In progress", RESOLVED: "Done" }[s] ||
    s ||
    "—";
  return `<span class="pill ${cls}">${label}</span>`;
}

function dayValue(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The picked time is local to this browser; send it with its zone so the server keeps the same moment. */
function isoValue(value) {
  if (!value) return "";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

function showError(host, err) {
  let msg = host.querySelector("[data-company-msg]");
  if (!msg) {
    msg = document.createElement("p");
    msg.dataset.companyMsg = "";
    msg.setAttribute("role", "alert");
    host.append(msg);
  }
  msg.className = "error small";
  msg.textContent = err?.message || String(err);
}

/** Runs one save at a time per form or button and shows what went wrong. */
async function once(control, host, run) {
  if (!control || control.dataset.busy) return;
  control.dataset.busy = "1";
  const buttons = control.matches("button") ? [control] : [...control.querySelectorAll('button[type="submit"]')];
  buttons.forEach((b) => (b.disabled = true));
  const old = host.querySelector("[data-company-msg]");
  if (old) old.textContent = "";
  try {
    await run();
  } catch (err) {
    showError(host, err);
  } finally {
    delete control.dataset.busy;
    buttons.forEach((b) => (b.disabled = false));
  }
}

function onSave(form, run) {
  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const host = form.classList.contains("list-toolbar") ? form.parentElement : form;
    return once(form, host, () => run(fd));
  });
}

function onAct(btn, run) {
  btn.addEventListener("click", () => once(btn, btn.closest("td, article") || btn.parentElement, run));
}

function whenLabel(value) {
  if (!value) return "Not set";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "Not set";
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function statusOptions(selected) {
  return JOURNEY.map((s) => `<option value="${s}" ${s === selected ? "selected" : ""}>${STATUS_LABEL[s]}</option>`).join("");
}

function help(ctx, title, text) {
  return ctx.infoTipHtml ? ctx.infoTipHtml(title, text) : "";
}

function head(ctx, title, lede, helpText) {
  if (ctx.pageHead) return ctx.pageHead(title, lede, helpText);
  return `<div class="bar"><h2>${title}</h2><p class="muted small">${lede || ""}</p></div>`;
}

function callReason(row) {
  if (row.status === "LEAD") return "New lead. Call and book a demo.";
  if (row.status === "TRIAL" && row.trialDay) return `Trial day ${row.trialDay}. Call on days 2, 7, and 12.`;
  if (row.status === "IRREGULAR") return "Irregular use. Call center checks in.";
  if (row.status === "CHURNED") return "Churned. Record the reason and try to win back.";
  if (row.followUpAt) return "Follow-up date is due.";
  return row.nextAction || "Open and update the record.";
}

export async function renderCompanyHome(ctx) {
  const el = document.getElementById("view-dashboard");
  try {
    const summary = await ctx.api("/company/summary");
    if (ctx.user.role === "ANALYTICS") {
      el.innerHTML = analyticsHtml(summary, ctx);
      return;
    }
    const counts = summary.counts || {};
    const views = ROLE_VIEWS[ctx.user.role] || [];
    const next = [];
    if (summary.dueCalls && views.includes("company-calls")) {
      next.push({
        view: "company-calls",
        title: `${summary.dueCalls} call${summary.dueCalls === 1 ? "" : "s"} due today`,
        detail: "Open Today's calls, speak to the doctor, then save what happened.",
      });
    }
    if (summary.openTickets && views.includes("company-tickets")) {
      next.push({
        view: "company-tickets",
        title: `${summary.openTickets} support ticket${summary.openTickets === 1 ? "" : "s"} still open`,
        detail: "Open Support tickets and update the status after you help.",
      });
    }
    if ((counts.LEAD || 0) && views.includes("company-work")) {
      next.push({
        view: "company-work",
        title: `${counts.LEAD} new lead${counts.LEAD === 1 ? "" : "s"} waiting`,
        detail: "Open Doctor journey, call the doctor, and book a demo.",
      });
    }
    if (ctx.user.role === "BILLING") {
      next.push({
        view: "company-billing",
        title: "Check clinics that have not paid yet",
        detail: "Open Company billing and confirm a payment after the money is received.",
      });
    }
    el.innerHTML = `
      <div class="company-summary-page">
      ${head(ctx, "Today's desk", "Start with the people who need a call, a ticket, or a follow-up today.", "Each number is how many doctors are on that step. Open Doctor journey to work a record. Changing a step does not lock the clinic app.")}
      ${nextHtml(next)}
      <div class="company-kpis">
        <article class="dash-kpi"><div class="k">Calls due</div><div class="v">${summary.dueCalls || 0}</div><p class="hint">Doctors who need a call today.</p></article>
        <article class="dash-kpi"><div class="k">Open tickets</div><div class="v">${summary.openTickets || 0}</div><p class="hint">Support requests still waiting.</p></article>
        <article class="dash-kpi"><div class="k">New leads</div><div class="v">${counts.LEAD || 0}</div><p class="hint">Names that still need a first call.</p></article>
        <article class="dash-kpi"><div class="k">On trial</div><div class="v">${counts.TRIAL || 0}</div><p class="hint">Clinics using the product before paying.</p></article>
      </div>
      <section class="company-panel">
        <h3>Doctor journey</h3>
        <div class="journey-grid">
          ${JOURNEY.map((s) => `<article class="journey-card"><div class="k">${STATUS_LABEL[s]}</div><div class="v">${counts[s] || 0}</div><p class="hint">${STATUS_HELP[s]}</p></article>`).join("")}
        </div>
      </section>
      ${summary.referralCode ? `<section class="company-panel"><h3>Your referral code</h3><p><strong>${ctx.escHtml(summary.referralCode)}</strong></p><p class="muted small">A clinic can type this when they register on the store.</p></section>` : ""}
      </div>`;
    el.querySelectorAll(".dash-jump").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelector(`aside .nav[data-view="${btn.dataset.jump}"]`)?.click();
      });
    });
  } catch (err) {
    el.innerHTML = `${head(ctx, "Today's desk", "", "")}<p class="error">${ctx.escHtml(err.message)}</p>`;
  }
}

function usageShare(part, total) {
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)));
}

function analyticsHtml(data, ctx) {
  const journey = data.journey || {};
  const usage = data.usage14 || {};
  const tickets = data.tickets || {};
  const usageTotal = (usage.regular || 0) + (usage.irregular || 0) + (usage.idle || 0);
  return `
    <div class="analytics-page">
    ${head(ctx, "Analytics", "Totals only. This page does not show patient names or clinic phone numbers.", "Use these totals to see growth, trial movement, and churn. Open a clinic record from another desk if you need a name.")}
    <div class="analytics-kpis">
      <article class="dash-kpi"><div class="k">Clinics</div><div class="v">${data.clinics || 0}</div><p class="hint">Registered clinics on the platform.</p></article>
      <article class="dash-kpi"><div class="k">Journey doctors</div><div class="v">${data.companyDoctors || 0}</div><p class="hint">Leads and clinics the company is following.</p></article>
      <article class="dash-kpi"><div class="k">Signed prescriptions</div><div class="v">${data.signedPrescriptions14 || 0}</div><p class="hint">Prescriptions signed in the last two weeks.</p></article>
      <article class="dash-kpi"><div class="k">Paid payments</div><div class="v">${data.paidPayments || 0}</div><p class="hint">Payments marked paid.</p></article>
    </div>
    <div class="analytics-split">
      <section class="analytics-panel">
        <div class="rel-title"><h3>Doctor journey</h3>${help(ctx, "Journey totals", "Lead is a new name. Confirmed means the first payment arrived. Regular means 8 or more prescription days in the last 14.")}</div>
        <div class="journey-grid">
          ${JOURNEY.map((s) => `<article class="journey-card"><div class="k">${STATUS_LABEL[s]}</div><div class="v">${journey[s] || 0}</div><p class="hint">${STATUS_HELP[s]}</p></article>`).join("")}
        </div>
      </section>
      <section class="analytics-panel">
        <h3>Use in the last 14 days</h3>
        <div class="usage-list">
          ${[
            ["Regular, 8 or more days", usage.regular || 0],
            ["Irregular, 1 to 7 days", usage.irregular || 0],
            ["No prescription days", usage.idle || 0],
          ]
            .map(
              ([label, value]) => `<div class="usage-row">
                <div class="usage-row-head"><span>${label}</span><strong>${value}</strong></div>
                <div class="usage-bar" aria-hidden="true"><span style="width:${usageShare(value, usageTotal)}%"></span></div>
              </div>`
            )
            .join("")}
        </div>
        <h3>Support tickets</h3>
        <div class="journey-grid journey-grid-3">
          <article class="journey-card"><div class="k">Open</div><div class="v">${tickets.OPEN || 0}</div></article>
          <article class="journey-card"><div class="k">In progress</div><div class="v">${tickets.IN_PROGRESS || 0}</div></article>
          <article class="journey-card"><div class="k">Done</div><div class="v">${tickets.RESOLVED || 0}</div></article>
        </div>
      </section>
    </div>
    </div>`;
}

export async function renderCompanyView(view, ctx) {
  if (view === "company-work") return renderWork(ctx);
  if (view === "company-calls") return renderCalls(ctx);
  if (view === "company-tickets") return renderTickets(ctx);
  if (view === "company-billing") return renderBilling(ctx);
  if (view === "company-analytics") return renderAnalytics(ctx);
  if (view === "company-staff") return renderStaff(ctx);
}

async function renderWork(ctx) {
  const el = document.getElementById("view-company-work");
  const canCreate = ["SUPER_ADMIN", "ADMIN", "SALES", "AGENT"].includes(ctx.user.role);
  let rows = [];
  try {
    const params = new URLSearchParams();
    if (workUi.q) params.set("q", workUi.q);
    if (workUi.status) params.set("status", workUi.status);
    rows = await ctx.api(`/company/doctors?${params}`);
  } catch (err) {
    el.innerHTML = `${head(ctx, "Doctor journey", "", "")}<p class="error">${ctx.escHtml(err.message)}</p>`;
    return;
  }
  el.innerHTML = `
    ${head(
      ctx,
      "Doctor journey",
      "Find the doctor, open the record, then save the next step.",
      "The path is Lead, Demo, Trial, Confirmed, Regular, Irregular, Churned, Won back. Open a row to change the step, set a follow-up, or log a call. This step is separate from clinic login."
    )}
    <div class="journey-steps" role="tablist" aria-label="Filter by step">
      <button type="button" data-step="" class="${workUi.status ? "" : "is-active"}">All</button>
      ${JOURNEY.map((s) => `<button type="button" data-step="${s}" class="${workUi.status === s ? "is-active" : ""}">${STATUS_LABEL[s]}</button>`).join("")}
    </div>
    <div class="bar company-work-bar">
      <form id="company-work-filter" class="list-toolbar">
        <label class="grow"><span>Search</span>
          <input name="q" type="search" value="${ctx.escHtml(workUi.q)}" placeholder="Doctor, clinic, or phone" />
        </label>
        <button type="submit">Search</button>
      </form>
      ${canCreate ? `<button type="button" id="company-lead-open">Add a lead</button>` : ""}
    </div>
    <div class="card list-panel">
      <table>
        <thead><tr><th>Doctor</th><th>Clinic</th><th>Step</th><th>Next action</th><th>Owner</th><th></th></tr></thead>
        <tbody>
          ${
            rows
              .map(
                (r) => `<tr>
                  <td>${ctx.escHtml(r.doctorName)}<div class="muted small">${ctx.escHtml(r.phone || "No phone")}</div></td>
                  <td>${ctx.escHtml(r.clinicName)}</td>
                  <td>${statusPill(r.status)}${r.suggestedStatus ? `<div class="muted small">Suggested: ${statusLabel(r.suggestedStatus)}</div>` : ""}</td>
                  <td>${ctx.escHtml(r.nextAction || STATUS_HELP[r.status] || "")}</td>
                  <td>${ctx.escHtml(r.ownerName || "Unassigned")}</td>
                  <td><button type="button" data-company-open="${r.id}">Open</button>
                    ${!r.ownerId && ctx.user.role === "SALES" ? `<button type="button" class="secondary" data-company-claim="${r.id}">Take this lead</button>` : ""}</td>
                </tr>`
              )
              .join("") || `<tr><td colspan="6" class="company-empty">No doctors match this filter. Add a lead, or clear the search.</td></tr>`
          }
        </tbody>
      </table>
    </div>`;
  el.querySelector("#company-work-filter")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    workUi.q = String(new FormData(e.target).get("q") || "").trim();
    await renderWork(ctx);
  });
  el.querySelectorAll("[data-step]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      workUi.status = btn.dataset.step || "";
      await renderWork(ctx);
    });
  });
  el.querySelector("#company-lead-open")?.addEventListener("click", () => openLeadForm(ctx));
  el.querySelectorAll("[data-company-claim]").forEach((btn) => {
    onAct(btn, async () => {
      await ctx.api(`/company/doctors/${btn.dataset.companyClaim}/claim`, { method: "POST", body: "{}" });
      await renderWork(ctx);
    });
  });
  el.querySelectorAll("[data-company-open]").forEach((btn) => {
    onAct(btn, () => openDoctor(ctx, btn.dataset.companyOpen, () => renderWork(ctx)));
  });
}

function openLeadForm(ctx) {
  ctx.openModal({
    title: "Add a lead",
    subtitle: "A lead is a doctor who is not on a trial yet.",
    bodyHtml: `
      <form id="company-lead-form" class="form-stack">
        <label><span>Doctor name</span><input name="doctorName" required minlength="2" /></label>
        <label><span>Clinic name</span><input name="clinicName" required minlength="2" /></label>
        <label><span>Phone</span><input name="phone" placeholder="01XXXXXXXXX" /></label>
        <label><span>Email</span><input name="email" type="email" /></label>
        <div class="modal-actions">
          <button type="submit">Save lead</button>
          <button type="button" class="secondary" data-admin-modal-close>Cancel</button>
        </div>
      </form>`,
  });
  onSave(document.getElementById("company-lead-form"), async (fd) => {
    await ctx.api("/company/doctors", {
      method: "POST",
      body: JSON.stringify({
        doctorName: String(fd.get("doctorName") || "").trim(),
        clinicName: String(fd.get("clinicName") || "").trim(),
        phone: String(fd.get("phone") || "").trim() || undefined,
        email: String(fd.get("email") || "").trim() || undefined,
      }),
    });
    ctx.closeModal();
    await renderWork(ctx);
  });
}

async function openDoctor(ctx, id, refresh) {
  const row = await ctx.api(`/company/doctors/${id}`);
  const canEdit = ["SUPER_ADMIN", "ADMIN", "SALES", "AGENT", "CALL_CENTER", "BILLING"].includes(ctx.user.role);
  const canCall = ["SUPER_ADMIN", "ADMIN", "SALES", "AGENT", "CALL_CENTER"].includes(ctx.user.role);
  // The server lets call center change only the step, the next action, and the follow-up.
  const canNote = ctx.user.role !== "CALL_CENTER";
  const nextAction = row.nextAction || STATUS_HELP[row.status] || "";
  ctx.openModal({
    title: row.doctorName,
    subtitle: `${row.clinicName} · ${statusLabel(row.status)}`,
    wide: true,
    bodyHtml: `
      <div class="admin-detail-grid">
        <div><span class="field-label">Phone</span><p>${ctx.escHtml(row.phone || "No phone")}</p></div>
        <div><span class="field-label">Email</span><p>${ctx.escHtml(row.email || "No email")}</p></div>
        <div><span class="field-label">Next action</span><p>${ctx.escHtml(row.nextAction || STATUS_HELP[row.status] || "")}</p></div>
        <div><span class="field-label">Prescription days, 14 days</span><p>${row.activeDays14 || 0}${
          row.suggestedStatus ? ` · Suggested: ${statusLabel(row.suggestedStatus)}` : ""
        } ${help(ctx, "Suggested step", "The suggestion uses prescription days and payment dates. You choose the step. Saving a step does not lock the clinic app.")}</p></div>
        ${row.commissionBdt != null ? `<div><span class="field-label">Commission</span><p>৳${row.commissionBdt} ${row.commissionPaid ? "(paid)" : "(not paid yet)"}</p></div>` : ""}
      </div>
      ${
        row.account
          ? `<div class="card"><h3>Account and devices</h3>
              <p>${ctx.escHtml(row.account.owner?.fullName || "No owner")} · ${ctx.escHtml(row.account.owner?.phone || "")}</p>
              <ul>${(row.account.devices || [])
                .map((d) => `<li>${ctx.escHtml(d.app || "App")} · ${ctx.escHtml(d.deviceName || "Device")} · ${whenLabel(d.lastUsedAt)}</li>`)
                .join("") || "<li class='muted'>No signed-in device</li>"}</ul></div>`
          : ""
      }
      ${
        canEdit
          ? `<form id="company-doctor-form" class="card form-stack">
              <h3>Update this doctor ${help(ctx, "Update the step", "Choose the current step. If the clinic stopped, write the churn reason. Follow-up is the next date someone should call.")}</h3>
              <label><span>Step</span><select name="status">${statusOptions(row.status)}</select></label>
              <label><span>Next action</span><input name="nextAction" value="${ctx.escHtml(nextAction)}" /></label>
              <label><span>Follow-up</span><input name="followUpAt" type="datetime-local" value="${dayValue(row.followUpAt)}" /></label>
              <label><span>Churn reason</span><input name="churnReason" value="${ctx.escHtml(row.churnReason || "")}" placeholder="Needed when the step is Churned" /></label>
              <label><span>Notes</span><textarea name="notes" ${canNote ? "" : "readonly"}>${ctx.escHtml(row.notes || "")}</textarea></label>
              <div class="modal-actions"><button type="submit">Save</button></div>
            </form>`
          : ""
      }
      ${
        canCall
          ? `<form id="company-call-form" class="card form-stack">
              <h3>Log a call</h3>
              <label><span>What happened</span><input name="result" required minlength="2" placeholder="Reached, no answer, or demo booked" /></label>
              <label><span>Note</span><input name="note" /></label>
              <label><span>Call again on</span><input name="followUpAt" type="datetime-local" /></label>
              <div class="modal-actions"><button type="submit">Save call</button></div>
            </form>`
          : ""
      }
      <div class="card">
        <h3>Call history</h3>
        <ul>${(row.calls || [])
          .map((c) => `<li>${ctx.escHtml(c.staffName)} · ${ctx.escHtml(c.result)} · ${ctx.escHtml(c.note || "")} · ${whenLabel(c.calledAt)}</li>`)
          .join("") || "<li class='muted'>No calls yet</li>"}</ul>
      </div>`,
  });
  onSave(document.getElementById("company-doctor-form"), async (fd) => {
    const status = String(fd.get("status") || row.status);
    const action = String(fd.get("nextAction") || "").trim();
    await ctx.api(`/company/doctors/${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        status,
        // An untouched action belongs to the old step; the server fills in the new step's action.
        ...(status !== row.status && action === nextAction.trim() ? {} : { nextAction: action }),
        followUpAt: isoValue(fd.get("followUpAt")),
        churnReason: String(fd.get("churnReason") || ""),
        ...(canNote ? { notes: String(fd.get("notes") || "") } : {}),
      }),
    });
    ctx.closeModal();
    await refresh();
  });
  onSave(document.getElementById("company-call-form"), async (fd) => {
    await ctx.api(`/company/doctors/${id}/calls`, {
      method: "POST",
      body: JSON.stringify({
        result: String(fd.get("result") || "").trim(),
        note: String(fd.get("note") || "").trim() || undefined,
        followUpAt: isoValue(fd.get("followUpAt")),
      }),
    });
    ctx.closeModal();
    await refresh();
  });
}

async function renderCalls(ctx) {
  const el = document.getElementById("view-company-calls");
  let rows = [];
  try {
    rows = await ctx.api("/company/calls/today");
  } catch (err) {
    el.innerHTML = `${head(ctx, "Today's calls", "", "")}<p class="error">${ctx.escHtml(err.message)}</p>`;
    return;
  }
  const shown = rows.filter((r) => matchesText(callsUi.q, r.doctorName, r.clinicName, r.phone, callReason(r)));
  el.innerHTML = `
    ${head(
      ctx,
      "Today's calls",
      "Open a row, call the doctor, then save what happened.",
      "This list shows new leads, trial days 2, 7, and 12, irregular clinics, churn follow-up, and any follow-up date that is due today."
    )}
    <div class="bar company-work-bar">
    <form id="company-calls-filter" class="list-toolbar">
      <label class="grow"><span>Search</span>
        <input name="q" type="search" value="${ctx.escHtml(callsUi.q)}" placeholder="Doctor, clinic, phone, or reason" />
      </label>
      <button type="submit">Search</button>
    </form>
    </div>
    <div class="card list-panel">
      <table>
        <thead><tr><th>Doctor</th><th>Phone</th><th>Why call</th><th>Follow-up</th><th></th></tr></thead>
        <tbody>
          ${
            shown
              .map(
                (r) => `<tr>
                  <td>${ctx.escHtml(r.doctorName)}<div class="muted small">${ctx.escHtml(r.clinicName)} · ${statusLabel(r.status)}</div></td>
                  <td class="call-phone">${
                    r.phone
                      ? `<a href="tel:${ctx.escHtml(String(r.phone).replace(/[^\d+]/g, ""))}">${ctx.escHtml(r.phone)}</a>`
                      : "No phone"
                  }</td>
                  <td>${ctx.escHtml(callReason(r))}</td>
                  <td>${whenLabel(r.followUpAt)}</td>
                  <td><button type="button" data-company-open="${r.id}">Open</button></td>
                </tr>`
              )
              .join("") || `<tr><td colspan="5" class="company-empty">No calls are due today.</td></tr>`
          }
        </tbody>
      </table>
    </div>`;
  el.querySelector("#company-calls-filter")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    callsUi.q = String(new FormData(e.target).get("q") || "").trim();
    await renderCalls(ctx);
  });
  el.querySelectorAll("[data-company-open]").forEach((btn) => {
    onAct(btn, () => openDoctor(ctx, btn.dataset.companyOpen, () => renderCalls(ctx)));
  });
}

async function renderTickets(ctx) {
  const el = document.getElementById("view-company-tickets");
  let rows = [];
  let doctors = [];
  try {
    rows = await ctx.api("/company/tickets");
    doctors = await ctx.api("/company/doctors");
  } catch (err) {
    el.innerHTML = `${head(ctx, "Support tickets", "", "")}<p class="error">${ctx.escHtml(err.message)}</p>`;
    return;
  }
  const shownTickets = rows.filter((t) =>
    matchesText(ticketsUi.q, t.subject, t.detail, t.doctor?.doctorName, t.status, ...(t.notes || []).map((n) => n.body))
  );
  el.innerHTML = `
    ${head(
      ctx,
      "Support tickets",
      "Open tickets are shown first. Update the status after you help.",
      "Use a ticket for login help, setup, or training. Link the doctor so Account can show the clinic owner and the last signed-in device."
    )}
    <div class="bar company-work-bar">
      <form id="company-tickets-filter" class="list-toolbar">
        <label class="grow"><span>Search</span>
          <input name="q" type="search" value="${ctx.escHtml(ticketsUi.q)}" placeholder="Subject, doctor, or note" />
        </label>
        <button type="submit">Search</button>
      </form>
      <button type="button" id="company-ticket-open">New ticket</button>
    </div>
    <div class="company-kpis">
      <article class="dash-kpi"><div class="k">Open</div><div class="v">${rows.filter((t) => t.status === "OPEN").length}</div><p class="hint">Waiting for the first reply.</p></article>
      <article class="dash-kpi"><div class="k">In progress</div><div class="v">${rows.filter((t) => t.status === "IN_PROGRESS").length}</div><p class="hint">Someone is already helping.</p></article>
      <article class="dash-kpi"><div class="k">Done</div><div class="v">${rows.filter((t) => t.status === "RESOLVED").length}</div><p class="hint">Closed after the clinic was helped.</p></article>
      <article class="dash-kpi"><div class="k">Still open</div><div class="v">${rows.filter((t) => t.status !== "RESOLVED").length}</div><p class="hint">Open and in progress together.</p></article>
    </div>
    <div class="card list-panel">
      ${
        shownTickets
          .map(
            (t) => `<article class="card">
            <div class="ticket-card-head"><strong>${ctx.escHtml(t.subject)}</strong> ${statusPill(t.status)}</div>
            <p class="muted small">${ctx.escHtml(t.doctor?.doctorName || "No doctor linked")} · ${ctx.escHtml(t.detail || "No detail")}</p>
            ${
              t.notes?.length
                ? `<ul class="muted small">${t.notes
                    .map((n) => `<li>${ctx.escHtml(n.author?.fullName || "")} · ${ctx.escHtml(n.body)} · ${whenLabel(n.createdAt)}</li>`)
                    .join("")}</ul>`
                : ""
            }
            <form data-ticket="${t.id}" class="list-toolbar">
              <label><span>Status</span>
                <select name="status">
                  <option value="OPEN" ${t.status === "OPEN" ? "selected" : ""}>Open</option>
                  <option value="IN_PROGRESS" ${t.status === "IN_PROGRESS" ? "selected" : ""}>In progress</option>
                  <option value="RESOLVED" ${t.status === "RESOLVED" ? "selected" : ""}>Done</option>
                </select>
              </label>
              <label class="grow"><span>Note</span><input name="note" placeholder="What you did" /></label>
              <button type="submit">Save</button>
              ${t.doctorId ? `<button type="button" class="secondary" data-company-open="${t.doctorId}">Account</button>` : ""}
            </form>
          </article>`
          )
          .join("") || `<p class="company-empty">No tickets yet. Use New ticket when a clinic asks for help.</p>`
      }
    </div>`;
  el.querySelector("#company-tickets-filter")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    ticketsUi.q = String(new FormData(e.target).get("q") || "").trim();
    await renderTickets(ctx);
  });
  el.querySelector("#company-ticket-open")?.addEventListener("click", () => {
    ctx.openModal({
      title: "New ticket",
      subtitle: "Link the doctor if you know which clinic asked for help.",
      bodyHtml: `
        <form id="company-ticket-form" class="form-stack">
          <label><span>Subject</span><input name="subject" required minlength="3" placeholder="Cannot sign in" /></label>
          <label><span>Detail</span><textarea name="detail"></textarea></label>
          <label><span>Doctor</span>
            <select name="doctorId">
              <option value="">No linked doctor</option>
              ${doctors.map((d) => `<option value="${d.id}">${ctx.escHtml(d.doctorName)} · ${ctx.escHtml(d.clinicName)}</option>`).join("")}
            </select>
          </label>
          <div class="modal-actions">
            <button type="submit">Open ticket</button>
            <button type="button" class="secondary" data-admin-modal-close>Cancel</button>
          </div>
        </form>`,
    });
    onSave(document.getElementById("company-ticket-form"), async (fd) => {
      await ctx.api("/company/tickets", {
        method: "POST",
        body: JSON.stringify({
          subject: String(fd.get("subject") || "").trim(),
          detail: String(fd.get("detail") || "").trim() || undefined,
          doctorId: String(fd.get("doctorId") || "") || undefined,
        }),
      });
      ctx.closeModal();
      await renderTickets(ctx);
    });
  });
  el.querySelectorAll("form[data-ticket]").forEach((form) => {
    onSave(form, async (fd) => {
      await ctx.api(`/company/tickets/${form.dataset.ticket}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: String(fd.get("status") || ""),
          note: String(fd.get("note") || "").trim() || undefined,
        }),
      });
      await renderTickets(ctx);
    });
  });
  el.querySelectorAll("[data-company-open]").forEach((btn) => {
    onAct(btn, () => openDoctor(ctx, btn.dataset.companyOpen, () => renderTickets(ctx)));
  });
}

async function renderBilling(ctx) {
  const el = document.getElementById("view-company-billing");
  let subs = [];
  let payments = [];
  try {
    subs = await ctx.api("/billing/subscriptions");
    payments = await ctx.api("/billing/payments");
  } catch (err) {
    el.innerHTML = `${head(ctx, "Company billing", "", "")}<p class="error">${ctx.escHtml(err.message)}</p>`;
    return;
  }
  const shownSubs = subs.filter((s) => matchesText(billingUi.q, s.clinic?.name, s.plan?.name, s.status));
  const shownPays = payments.filter((p) => matchesText(billingUi.q, p.clinic?.name, p.tranId, p.status));
  el.innerHTML = `
    ${head(
      ctx,
      "Company billing",
      "Confirm a payment after the money is received. Plan prices stay on the Plans page.",
      "Waiting for payment and past due clinics can be confirmed here. Confirming starts or renews the clinic plan. This does not change the doctor journey step by itself."
    )}
    <div class="company-kpis">
      <article class="dash-kpi"><div class="k">Subscriptions</div><div class="v">${subs.length}</div><p class="hint">Clinic plans on file.</p></article>
      <article class="dash-kpi"><div class="k">Active</div><div class="v">${subs.filter((s) => s.status === "ACTIVE").length}</div><p class="hint">Clinics whose plan is on.</p></article>
      <article class="dash-kpi"><div class="k">Need payment</div><div class="v">${subs.filter((s) => s.status !== "ACTIVE").length}</div><p class="hint">Waiting, past due, or not started.</p></article>
      <article class="dash-kpi"><div class="k">Payments</div><div class="v">${payments.length}</div><p class="hint">Gateway payments recorded.</p></article>
    </div>
    <form id="company-billing-filter" class="list-toolbar">
      <label class="grow"><span>Search</span>
        <input name="q" type="search" value="${ctx.escHtml(billingUi.q)}" placeholder="Clinic, plan, or status" />
      </label>
      <button type="submit">Search</button>
    </form>
    <div class="card list-panel">
      <h3>Subscriptions</h3>
      <table>
        <thead><tr><th>Clinic</th><th>Plan</th><th>Status</th><th>Paid until</th><th></th></tr></thead>
        <tbody>
          ${
            shownSubs
              .map(
                (s) => `<tr>
                <td>${ctx.escHtml(s.clinic?.name || "")}</td>
                <td>${ctx.escHtml(s.plan?.name || "")}</td>
                <td>${statusPill(s.status)}</td>
                <td>${s.currentPeriodEnd ? String(s.currentPeriodEnd).slice(0, 10) : "—"}</td>
                <td>${s.status !== "ACTIVE" ? `<button type="button" data-activate="${s.id}">Confirm payment</button>` : `<span class="muted small">Active</span>`}</td>
              </tr>`
              )
              .join("") || `<tr><td colspan="5" class="company-empty">No subscriptions yet.</td></tr>`
          }
        </tbody>
      </table>
    </div>
    <div class="card list-panel">
      <h3>Payments</h3>
      <table>
        <thead><tr><th>Clinic</th><th>Amount</th><th>Status</th><th>Reference</th><th></th></tr></thead>
        <tbody>
          ${
            shownPays
              .map(
                (p) => `<tr>
                <td>${ctx.escHtml(p.clinic?.name || "")}</td>
                <td>৳${p.amountBdt}</td>
                <td>${statusPill(p.status)}</td>
                <td>${ctx.escHtml(p.tranId || "")}</td>
                <td>${p.status === "REVIEW" ? `<button type="button" data-approve="${p.id}">Approve held payment</button>` : ""}</td>
              </tr>`
              )
              .join("") || `<tr><td colspan="5" class="company-empty">No payments yet.</td></tr>`
          }
        </tbody>
      </table>
    </div>`;
  el.querySelector("#company-billing-filter")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    billingUi.q = String(new FormData(e.target).get("q") || "").trim();
    await renderBilling(ctx);
  });
  el.querySelectorAll("[data-activate]").forEach((btn) => {
    onAct(btn, async () => {
      if (!window.confirm("Confirm this payment and turn the clinic plan on?")) return;
      await ctx.api(`/billing/subscriptions/${btn.dataset.activate}/activate`, {
        method: "POST",
        body: JSON.stringify({ paymentNote: "Confirmed by billing" }),
      });
      await renderBilling(ctx);
    });
  });
  el.querySelectorAll("[data-approve]").forEach((btn) => {
    onAct(btn, async () => {
      if (!window.confirm("Approve this held payment?")) return;
      await ctx.api(`/billing/payments/${btn.dataset.approve}/approve-review`, {
        method: "POST",
        body: "{}",
      });
      await renderBilling(ctx);
    });
  });
}

async function renderAnalytics(ctx) {
  const el = document.getElementById("view-company-analytics");
  try {
    const data = await ctx.api("/company/analytics");
    el.innerHTML = analyticsHtml(data, ctx);
  } catch (err) {
    el.innerHTML = `${head(ctx, "Analytics", "", "")}<p class="error">${ctx.escHtml(err.message)}</p>`;
  }
}

async function renderStaff(ctx) {
  const el = document.getElementById("view-company-staff");
  let rows = [];
  try {
    rows = await ctx.api("/company/staff");
  } catch (err) {
    el.innerHTML = `${head(ctx, "Company staff", "", "")}<p class="error">${ctx.escHtml(err.message)}</p>`;
    return;
  }
  const shownStaff = rows.filter((u) =>
    matchesText(staffUi.q, u.fullName, u.email, u.phone, ROLE_LABEL[u.role], u.referralCode)
  );
  el.innerHTML = `
    ${head(
      ctx,
      "Company staff",
      "These people work for the company. They are not clinic doctors or assistants.",
      "Choose the job first. Sales manager can see every lead. An agent gets a referral code. Leave the referral code empty and the system will make one."
    )}
    <div class="bar company-work-bar">
      <form id="company-staff-filter" class="list-toolbar">
        <label class="grow"><span>Search</span>
          <input name="q" type="search" value="${ctx.escHtml(staffUi.q)}" placeholder="Name, job, email, or code" />
        </label>
        <button type="submit">Search</button>
      </form>
      <button type="button" id="company-staff-open">Add staff</button>
    </div>
    <p class="muted small">${rows.length} staff account${rows.length === 1 ? "" : "s"}</p>
    <div class="card list-panel">
      <table>
        <thead><tr><th>Name</th><th>Job</th><th>Sign-in</th><th>Referral code</th></tr></thead>
        <tbody>
          ${
            shownStaff
              .map(
                (u) => `<tr>
                <td>${ctx.escHtml(u.fullName)}</td>
                <td>${ctx.escHtml(ROLE_LABEL[u.role] || u.role)}${u.companyManager ? " · manager" : ""}</td>
                <td>${ctx.escHtml(u.email || u.phone || "")}</td>
                <td>${ctx.escHtml(u.referralCode || "—")}</td>
              </tr>`
              )
              .join("") || `<tr><td colspan="4" class="company-empty">No company staff yet. Add the first person with Add staff.</td></tr>`
          }
        </tbody>
      </table>
    </div>`;
  el.querySelector("#company-staff-filter")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    staffUi.q = String(new FormData(e.target).get("q") || "").trim();
    await renderStaff(ctx);
  });
  el.querySelector("#company-staff-open")?.addEventListener("click", () => {
    ctx.openModal({
      title: "Add staff",
      subtitle: "They will sign in to this admin panel with the email and password you set.",
      bodyHtml: `
        <form id="company-staff-form" class="form-stack">
          <label><span>Full name</span><input name="fullName" required /></label>
          <label><span>Email</span><input name="email" type="email" required /></label>
          <label><span>Phone</span><input name="phone" /></label>
          <label><span>Password</span><input name="password" type="password" minlength="6" required /></label>
          <label><span>Job</span>
            <select name="role" id="company-staff-role">
              ${COMPANY_ROLES.map((r) => `<option value="${r}">${ROLE_LABEL[r]}</option>`).join("")}
            </select>
          </label>
          <p id="company-staff-role-help" class="muted small">${ROLE_HELP.SALES}</p>
          <label class="field-check">
            <span>Sales manager</span>
            <span class="field-check-control">
              <input name="companyManager" type="checkbox" />
              <span class="field-check-caption">Can see every lead</span>
            </span>
          </label>
          <label><span>Referral code</span><input name="referralCode" placeholder="Agents only. Leave empty to create one." /></label>
          <div class="modal-actions">
            <button type="submit">Create staff</button>
            <button type="button" class="secondary" data-admin-modal-close>Cancel</button>
          </div>
        </form>`,
    });
    document.getElementById("company-staff-role")?.addEventListener("change", (e) => {
      const helpEl = document.getElementById("company-staff-role-help");
      if (helpEl) helpEl.textContent = ROLE_HELP[e.target.value] || "";
    });
    onSave(document.getElementById("company-staff-form"), async (fd) => {
      await ctx.api("/users", {
        method: "POST",
        body: JSON.stringify({
          fullName: String(fd.get("fullName") || "").trim(),
          email: String(fd.get("email") || "").trim(),
          phone: String(fd.get("phone") || "").trim() || undefined,
          password: String(fd.get("password") || ""),
          role: String(fd.get("role") || ""),
          companyManager: fd.get("companyManager") === "on",
          referralCode: String(fd.get("referralCode") || "").trim() || undefined,
        }),
      });
      ctx.closeModal();
      await renderStaff(ctx);
    });
  });
}
