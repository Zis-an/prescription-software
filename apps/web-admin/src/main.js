import { controlsCopy, getAdminLang, setAdminLang } from "./controls-i18n.js";

const API =
  (typeof window !== "undefined" && window.CLINICAL_OS_API_URL) ||
  import.meta.env.VITE_API_URL ||
  "http://127.0.0.1:3001";

const state = {
  token: localStorage.getItem("cos.admin.token") || "",
  user: null,
  lang: getAdminLang(),
};

function syncLangSwitch() {
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.lang === state.lang);
  });
  document.documentElement.lang = state.lang === "bn" ? "bn" : "en";
}

document.querySelectorAll(".lang-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.lang = setAdminLang(btn.dataset.lang);
    syncLangSwitch();
    const controlsView = document.getElementById("view-controls");
    if (controlsView && !controlsView.hidden && state.user?.role === "SUPER_ADMIN") {
      void renderControls();
    }
  });
});
syncLangSwitch();

async function refreshSyncBadge() {
  let el = document.getElementById("sync-badge");
  if (!el) {
    el = document.createElement("div");
    el.id = "sync-badge";
    el.style.cssText =
      "position:fixed;bottom:12px;right:12px;background:#fff;border:1px solid #d7e2dd;padding:8px 12px;border-radius:8px;font-size:12px;font-weight:600;z-index:50;box-shadow:0 4px 14px rgba(0,0,0,.08)";
    document.body.appendChild(el);
  }
  try {
    const h = await fetch(`${API}/health`, { signal: AbortSignal.timeout(2000) });
    if (!h.ok) throw new Error("down");
    const s = await fetch(`${API}/sync/status`).then((r) => r.json());
    el.textContent = s.ready ? "Online · sync ready" : "Online · sync degraded";
    el.style.color = "#027a48";
  } catch {
    el.textContent = "Offline · API unreachable (sync paused)";
    el.style.color = "#b42318";
  }
}
refreshSyncBadge();
setInterval(refreshSyncBadge, 8000);

async function api(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(`${API}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(err.message || JSON.stringify(err));
  }
  if (res.status === 204) return null;
  return res.json();
}

function showApp(show) {
  document.getElementById("login-view").hidden = show;
  document.getElementById("app-view").hidden = !show;
}

async function bootSession() {
  if (!state.token) return showApp(false);
  try {
    state.user = await api("/auth/me");
    if (!["SUPER_ADMIN", "ADMIN"].includes(state.user.role)) {
      throw new Error("Admin role required");
    }
    document.getElementById("whoami").textContent = `${state.user.fullName} · ${state.user.role}`;
    document.querySelectorAll('aside .nav[data-view="controls"]').forEach((btn) => {
      btn.hidden = state.user.role !== "SUPER_ADMIN";
    });
    showApp(true);
    try {
      await renderDashboard();
    } catch (dashErr) {
      console.error(dashErr);
      const el = document.getElementById("view-dashboard");
      if (el) {
        el.innerHTML = `<div class="bar"><h2>Dashboard</h2></div>
          <p class="error">Signed in, but dashboard failed to load: ${dashErr.message || dashErr}</p>`;
      }
    }
  } catch (err) {
    state.token = "";
    localStorage.removeItem("cos.admin.token");
    showApp(false);
    const errEl = document.getElementById("login-error");
    if (errEl && err.message) {
      errEl.textContent = err.message;
      errEl.hidden = false;
    }
  }
}

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const errEl = document.getElementById("login-error");
  errEl.hidden = true;
  try {
    const data = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: fd.get("email"),
        password: fd.get("password"),
      }),
    });
    state.token = data.accessToken;
    localStorage.setItem("cos.admin.token", state.token);
    await bootSession();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.hidden = false;
  }
});

document.getElementById("logout").addEventListener("click", () => {
  state.token = "";
  localStorage.removeItem("cos.admin.token");
  showApp(false);
});

document.querySelectorAll("aside .nav").forEach((btn) => {
  btn.addEventListener("click", async () => {
    document.querySelectorAll("aside .nav").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const view = btn.dataset.view;
    document.querySelectorAll("main .view").forEach((v) => (v.hidden = true));
    document.getElementById(`view-${view}`).hidden = false;
    if (view === "dashboard") await renderDashboard();
    if (view === "controls") await renderControls();
    if (view === "users") await renderUsers();
    if (view === "chambers") await renderChambers();
    if (view === "medicines") await renderMedicines();
    if (view === "otp") await renderOtpLogs();
    if (view === "library") await renderLibrary();
    if (view === "sync") await renderSyncConflicts();
    if (view === "audit") await renderAudit();
  });
});

async function renderControls() {
  const el = document.getElementById("view-controls");
  if (state.user.role !== "SUPER_ADMIN") {
    el.innerHTML = `<div class="bar"><h2>Super controls</h2></div>
      <p class="error">Only SUPER_ADMIN can change org-wide colors, feature locks, and search blocklists.</p>`;
    return;
  }
  const t = controlsCopy(state.lang);
  const [c, users] = await Promise.all([api("/org/controls"), api("/users")]);
  const doctors = (users || []).filter((u) => u.role === "DOCTOR");
  const boundIds = new Set(c.sponsorDoctorIds || []);
  const targetMode = c.sponsorTargetMode === "selected" ? "selected" : "all";
  const bannerVal = String(c.bannerMessage || "").replace(/"/g, "&quot;");
  const esc = (v) => String(v || "").replace(/"/g, "&quot;");
  const how = (text) =>
    `<p class="ctrl-how"><span class="ctrl-how-label">${t.howTitle}</span> ${text}</p>`;
  const flag = (name, checked, label) =>
    `<label class="ctrl-flag"><input name="${name}" type="checkbox" ${checked ? "checked" : ""} /><span>${label}</span></label>`;
  const df = t.doctorFeatures.flags;
  const op = t.clinicOps.flags;
  const doctorPicks = doctors.length
    ? `<div class="sponsor-doctor-picks" id="sponsor-doctor-picks">
        ${doctors
          .map(
            (d) =>
              `<label class="ctrl-flag"><input type="checkbox" name="sponsorDoctorIds" value="${esc(d.id)}" ${
                boundIds.has(d.id) ? "checked" : ""
              } ${d.isActive === false ? "disabled" : ""} /><span>${esc(d.fullName || d.email || d.phone || d.id)}${
                d.isActive === false ? " (locked)" : ""
              }</span></label>`
          )
          .join("")}
      </div>`
    : `<p class="muted small">${t.pharma.noDoctors}</p>`;

  el.innerHTML = `
    <div class="controls-page">
      <header class="controls-head">
        <div>
          <h2>${t.title}</h2>
          <p class="muted small">${t.subtitle}</p>
        </div>
        <div class="controls-related">
          <span class="muted small">${t.also}</span>
          <button type="button" class="secondary ctrl-jump" data-jump="users">${t.usersLock}</button>
          <button type="button" class="secondary ctrl-jump" data-jump="medicines">${t.drugLock}</button>
          <button type="button" class="secondary ctrl-jump" data-jump="chambers">${t.chambers}</button>
        </div>
      </header>

      <aside class="ctrl-overall-how">${how(t.overallHow)}</aside>

      <form id="org-controls" class="controls-form">
        <div class="controls-grid">
          <section class="ctrl-section">
            <header class="ctrl-section-head">
              <h3>${t.appearance.title}</h3>
              <p>${t.appearance.blurb}</p>
            </header>
            ${how(t.appearance.how)}
            <div class="ctrl-colors">
              <label class="ctrl-color">
                <span>Brand</span>
                <input name="brandColor" type="color" value="${c.brandColor}" />
                <em class="swatch" style="background:${c.brandColor}"></em>
              </label>
              <label class="ctrl-color">
                <span>Soft</span>
                <input name="brandSoft" type="color" value="${c.brandSoft}" />
                <em class="swatch" style="background:${c.brandSoft};border:1px solid #cfd8d4"></em>
              </label>
              <label class="ctrl-color">
                <span>Hover</span>
                <input name="brandHover" type="color" value="${c.brandHover}" />
                <em class="swatch" style="background:${c.brandHover}"></em>
              </label>
            </div>
          </section>

          <section class="ctrl-section">
            <header class="ctrl-section-head">
              <h3>${t.clinicStatus.title}</h3>
              <p>${t.clinicStatus.blurb}</p>
            </header>
            ${how(t.clinicStatus.how)}
            <div class="ctrl-body">
              ${flag("maintenanceMode", c.maintenanceMode, t.clinicStatus.maintenance)}
              <div class="ctrl-fields-2">
                <label class="field"><span>${t.clinicStatus.banner}</span>
                  <input name="bannerMessage" maxlength="240" value="${bannerVal}" placeholder="${esc(t.clinicStatus.bannerPh)}" />
                </label>
                <label class="field"><span>${t.clinicStatus.maxRx}</span>
                  <input name="maxRxLines" type="number" min="1" max="40" value="${c.maxRxLines || 20}" />
                </label>
              </div>
            </div>
          </section>

          <section class="ctrl-section ctrl-span-2">
            <header class="ctrl-section-head">
              <h3>${t.pharma.title}</h3>
              <p>${t.pharma.blurb}</p>
            </header>
            ${how(t.pharma.how)}
            <div class="ctrl-body">
              <label class="ctrl-flag"><input name="sponsorEnabled" type="checkbox" ${c.sponsorEnabled ? "checked" : ""} /><span>${t.pharma.enable}</span></label>
              <div class="ctrl-fields-3">
                <label class="field"><span>${t.pharma.eyebrow}</span>
                  <input name="sponsorEyebrow" maxlength="80" value="${esc(c.sponsorEyebrow || "Partner product")}" placeholder="Partner product" />
                </label>
                <label class="field"><span>${t.pharma.productTitle}</span>
                  <input name="sponsorTitle" maxlength="120" value="${esc(c.sponsorTitle)}" placeholder="Napa 500 mg" />
                </label>
                <label class="field"><span>${t.pharma.caption}</span>
                  <input name="sponsorCaption" maxlength="200" value="${esc(c.sponsorCaption)}" placeholder="Short supporting line" />
                </label>
              </div>
              <div class="ctrl-fields-2">
                <label class="field"><span>${t.pharma.imageUrl}</span>
                  <input name="sponsorImageUrl" maxlength="500" value="${esc(c.sponsorImageUrl)}" placeholder="/sponsor-demo.svg or https://…" />
                </label>
                <label class="field"><span>${t.pharma.linkUrl}</span>
                  <input name="sponsorLinkUrl" maxlength="500" value="${esc(c.sponsorLinkUrl)}" placeholder="Optional https://…" />
                </label>
              </div>
              <div class="ctrl-fields-2" style="margin-top:8px">
                <label class="field"><span>${t.pharma.target}</span>
                  <select name="sponsorTargetMode" id="sponsor-target-mode">
                    <option value="all" ${targetMode === "all" ? "selected" : ""}>${t.pharma.targetAll}</option>
                    <option value="selected" ${targetMode === "selected" ? "selected" : ""}>${t.pharma.targetSelected}</option>
                  </select>
                </label>
              </div>
              <div class="sponsor-bind" id="sponsor-bind" style="${targetMode === "selected" ? "" : "display:none"}">
                <span class="field-label">${t.pharma.doctors}</span>
                <p class="muted small" style="margin:4px 0 8px">${t.pharma.doctorsHint}</p>
                ${doctorPicks}
              </div>
            </div>
          </section>

          <section class="ctrl-section">
            <header class="ctrl-section-head">
              <h3>${t.doctorFeatures.title}</h3>
              <p>${t.doctorFeatures.blurb}</p>
            </header>
            ${how(t.doctorFeatures.how)}
            <div class="ctrl-flags">
              ${flag("helperEnabled", c.helperEnabled, df.helperEnabled)}
              ${flag("helperDiagnoseEnabled", c.helperDiagnoseEnabled, df.helperDiagnoseEnabled)}
              ${flag("libraryEnabled", c.libraryEnabled, df.libraryEnabled)}
              ${flag("dictationEnabled", c.dictationEnabled, df.dictationEnabled)}
              ${flag("anatomy3dEnabled", c.anatomy3dEnabled, df.anatomy3dEnabled)}
              ${flag("medicineSearchEnabled", c.medicineSearchEnabled, df.medicineSearchEnabled)}
              ${flag("prescriptionSignEnabled", c.prescriptionSignEnabled, df.prescriptionSignEnabled)}
              ${flag("printEnabled", c.printEnabled, df.printEnabled)}
              ${flag("shareEnabled", c.shareEnabled, df.shareEnabled)}
            </div>
          </section>

          <section class="ctrl-section">
            <header class="ctrl-section-head">
              <h3>${t.clinicOps.title}</h3>
              <p>${t.clinicOps.blurb}</p>
            </header>
            ${how(t.clinicOps.how)}
            <div class="ctrl-flags">
              ${flag("patientRegisterEnabled", c.patientRegisterEnabled, op.patientRegisterEnabled)}
              ${flag("queueEnabled", c.queueEnabled, op.queueEnabled)}
              ${flag("syncPushEnabled", c.syncPushEnabled, op.syncPushEnabled)}
            </div>
            <div class="ctrl-body" style="margin-top:10px">
              <label class="field"><span>${t.clinicOps.blocklist}</span>
                <input name="blockTerms" value="${(c.searchBlocklist || []).join(", ").replace(/"/g, "&quot;")}" placeholder="${esc(t.clinicOps.blocklistPh)}" />
              </label>
              <p class="muted small" style="margin:4px 0 0">${t.clinicOps.blocklistHint}</p>
            </div>
          </section>
        </div>

        <footer class="controls-save">
          <button type="submit">${t.save}</button>
          <span id="controls-msg" class="muted small"></span>
        </footer>
      </form>
    </div>`;

  const form = document.getElementById("org-controls");
  const syncSwatches = () => {
    form.querySelectorAll(".ctrl-color").forEach((wrap) => {
      const inp = wrap.querySelector('input[type="color"]');
      const sw = wrap.querySelector(".swatch");
      if (inp && sw) sw.style.background = inp.value;
    });
  };
  form.querySelectorAll('input[type="color"]').forEach((inp) =>
    inp.addEventListener("input", syncSwatches)
  );

  const targetSelect = form.querySelector("#sponsor-target-mode");
  const bindBox = form.querySelector("#sponsor-bind");
  if (targetSelect && bindBox) {
    targetSelect.addEventListener("change", () => {
      bindBox.style.display = targetSelect.value === "selected" ? "" : "none";
    });
  }

  el.querySelectorAll(".ctrl-jump").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nav = document.querySelector(`aside .nav[data-view="${btn.dataset.jump}"]`);
      if (nav) nav.click();
    });
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const terms = String(fd.get("blockTerms") || "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const maxRxLines = Math.min(40, Math.max(1, Number(fd.get("maxRxLines")) || 20));
    const msg = document.getElementById("controls-msg");
    try {
      await api("/org/controls", {
        method: "PUT",
        body: JSON.stringify({
          brandColor: fd.get("brandColor"),
          brandSoft: fd.get("brandSoft"),
          brandHover: fd.get("brandHover"),
          helperEnabled: fd.get("helperEnabled") === "on",
          helperDiagnoseEnabled: fd.get("helperDiagnoseEnabled") === "on",
          libraryEnabled: fd.get("libraryEnabled") === "on",
          dictationEnabled: fd.get("dictationEnabled") === "on",
          anatomy3dEnabled: fd.get("anatomy3dEnabled") === "on",
          medicineSearchEnabled: fd.get("medicineSearchEnabled") === "on",
          prescriptionSignEnabled: fd.get("prescriptionSignEnabled") === "on",
          printEnabled: fd.get("printEnabled") === "on",
          shareEnabled: fd.get("shareEnabled") === "on",
          patientRegisterEnabled: fd.get("patientRegisterEnabled") === "on",
          queueEnabled: fd.get("queueEnabled") === "on",
          syncPushEnabled: fd.get("syncPushEnabled") === "on",
          maintenanceMode: fd.get("maintenanceMode") === "on",
          bannerMessage: String(fd.get("bannerMessage") || "").trim(),
          maxRxLines,
          sponsorEnabled: fd.get("sponsorEnabled") === "on",
          sponsorEyebrow: String(fd.get("sponsorEyebrow") || "").trim(),
          sponsorTitle: String(fd.get("sponsorTitle") || "").trim(),
          sponsorCaption: String(fd.get("sponsorCaption") || "").trim(),
          sponsorImageUrl: String(fd.get("sponsorImageUrl") || "").trim(),
          sponsorLinkUrl: String(fd.get("sponsorLinkUrl") || "").trim(),
          sponsorTargetMode: String(fd.get("sponsorTargetMode") || "all") === "selected" ? "selected" : "all",
          sponsorDoctorIds: fd.getAll("sponsorDoctorIds").map(String),
          searchBlocklist: { terms },
        }),
      });
      msg.textContent = controlsCopy(state.lang).saved;
      await renderControls();
    } catch (err) {
      msg.textContent = err.message || "Save failed";
    }
  });
}

async function renderDashboard() {
  const el = document.getElementById("view-dashboard");
  const [ops, medStats, audit, prescriptions, ready] = await Promise.all([
    api("/ops/summary").catch(() => null),
    api("/medicines/stats"),
    api("/audit?take=5"),
    api("/prescriptions?take=8").catch(() => []),
    fetch((window.CLINICAL_OS_API_URL || "http://127.0.0.1:3001").replace(/\/$/, "") + "/ready")
      .then((r) => r.json().catch(() => ({ status: r.ok ? "ready" : "not_ready" })))
      .catch(() => ({ status: "unreachable" })),
  ]);
  const medTotal = medStats.reduce((n, s) => n + s._count._all, 0);
  const c = ops?.counts || {};
  el.innerHTML = `
    <div class="bar"><h2>Dashboard</h2></div>
    <div class="stats">
      <div class="stat"><div class="k">API / DB</div><div class="v">${ready.status || "—"} / ${ops?.db ? "up" : ops ? "down" : "—"}</div></div>
      <div class="stat"><div class="k">Active users</div><div class="v">${c.activeUsers ?? "—"}</div></div>
      <div class="stat"><div class="k">Chambers</div><div class="v">${c.chambers ?? "—"}</div></div>
      <div class="stat"><div class="k">Medicines</div><div class="v">${c.medicines ?? medTotal}</div></div>
      <div class="stat"><div class="k">Signed today</div><div class="v">${c.signedRxToday ?? "—"}</div></div>
      <div class="stat"><div class="k">Open conflicts</div><div class="v">${c.openConflicts ?? "—"}</div></div>
      <div class="stat"><div class="k">Unassigned staff</div><div class="v">${c.staffWithoutChamber ?? "—"}</div></div>
    </div>
    <div class="card">
      <strong>Ops signals</strong>
      <p class="muted small">
        OTP mode <code>${ops?.auth?.otpMode || "—"}</code>
        · BMDC <code>${ops?.auth?.bmdcVerifyMode || "—"}</code>
        · Notify <code>${ops?.notify?.mode || "—"}</code>
        (SMS <code>${ops?.notify?.smsProvider || "—"}</code>
        / WA <code>${ops?.notify?.whatsappProvider || "—"}</code>)
      </p>
      ${
        (c.staffWithoutChamber || 0) > 0
          ? `<p class="error">Assign chambers to ${c.staffWithoutChamber} active doctor/assistant account(s) under Users.</p>`
          : `<p class="muted">All active doctors/assistants have at least one chamber.</p>`
      }
    </div>
    <div class="card">
      <strong>Recent prescriptions</strong>
      ${
        prescriptions.length
          ? `<table>
              <thead><tr><th>Patient</th><th>Doctor</th><th>Diagnosis</th><th>Signed</th><th>Verify</th></tr></thead>
              <tbody>
                ${prescriptions
                  .map(
                    (rx) => `<tr>
                      <td>${rx.patient?.name || "—"}</td>
                      <td>${rx.doctor?.fullName || "—"}</td>
                      <td>${rx.diagnosis || "—"}</td>
                      <td class="muted small">${rx.signedAt ? String(rx.signedAt).slice(0, 19).replace("T", " ") : "—"}</td>
                      <td><code>${rx.verifyCode || "—"}</code></td>
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>`
          : `<p class="muted">No signed prescriptions yet. Complete the assistant → doctor clinic-day loop.</p>`
      }
    </div>
    <div class="card">
      <strong>Medicine systems</strong>
      <ul>${medStats.map((s) => `<li>${s.system || "Unknown"}: ${s._count._all}</li>`).join("")}</ul>
      <p class="muted">Search ranking is controlled only by SUPER_ADMIN on the Drug KB page. Recent audits: ${audit.length}.</p>
    </div>`;
}

async function renderUsers() {
  const el = document.getElementById("view-users");
  const [users, chambers] = await Promise.all([api("/users"), api("/chambers")]);
  const canSuper = state.user.role === "SUPER_ADMIN";
  const chamberChecks = (name, selected = []) =>
    chambers.length
      ? `<div class="chamber-picks" data-name="${name}">
          ${chambers
            .map(
              (c) => `<label class="check"><input type="checkbox" value="${c.id}" ${
                selected.includes(c.id) ? "checked" : ""
              }/> ${c.name}</label>`
            )
            .join("")}
        </div>`
      : `<p class="muted small">Create a chamber first, then assign staff.</p>`;

  el.innerHTML = `
    <div class="bar"><h2>Users</h2></div>
    <form id="create-user" class="card stack">
      <div class="row">
        <label><span>Name</span><input name="fullName" required /></label>
        <label><span>Email</span><input name="email" type="email" /></label>
        <label><span>Phone</span><input name="phone" /></label>
        <label><span>Password</span><input name="password" type="password" minlength="6" /></label>
        <label><span>Role</span>
          <select name="role">
            ${canSuper ? '<option value="SUPER_ADMIN">SUPER_ADMIN</option>' : ""}
            <option value="ADMIN">ADMIN</option>
            <option value="DOCTOR" selected>DOCTOR</option>
            <option value="ASSISTANT">ASSISTANT</option>
            <option value="PATIENT">PATIENT</option>
            <option value="PHARMACIST">PHARMACIST</option>
          </select>
        </label>
      </div>
      <div>
        <span class="field-label">Chambers (doctors / assistants)</span>
        ${chamberChecks("create")}
      </div>
      <div class="field-action"><span>Action</span><button type="submit">Create user</button></div>
    </form>
    <table>
      <p class="muted">Locking an account blocks login and OTP immediately. Locked users cannot open doctor/assistant panels.</p>
      <thead><tr><th>Name</th><th>Role</th><th>Chambers</th><th>Email / Phone</th><th>Status</th><th></th></tr></thead>
      <tbody>
        ${users
          .map((u) => {
            const assigned = (u.chambers || []).map((c) => c.id);
            const names = (u.chambers || []).map((c) => c.name).join(", ") || "—";
            const self = u.id === state.user.id;
            return `<tr data-user="${u.id}" class="${u.isActive ? "" : "is-locked-row"}">
            <td>${u.fullName}${self ? ' <span class="muted small">(you)</span>' : ""}</td>
            <td><span class="badge">${u.role}</span></td>
            <td class="small">${names}</td>
            <td>${u.email || "—"}<br/><span class="muted small">${u.phone || ""}</span></td>
            <td>${u.isActive ? '<span class="badge ok">Active</span>' : '<span class="badge bad">Locked</span>'}</td>
            <td class="row-actions">
              <button type="button" class="secondary" data-toggle="${u.id}" data-active="${u.isActive}" ${
                self ? "disabled title=\"You cannot lock your own account\"" : ""
              }>${u.isActive ? "Lock account" : "Unlock"}</button>
              ${
                u.role === "DOCTOR" || u.role === "ASSISTANT"
                  ? `<button type="button" class="secondary" data-assign="${u.id}" data-selected="${assigned.join(",")}">Assign chambers</button>`
                  : ""
              }
            </td>
          </tr>`;
          })
          .join("")}
      </tbody>
    </table>
    <div id="assign-box" class="card" hidden style="margin-top:12px"></div>`;

  document.getElementById("create-user").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const chamberIds = [
      ...el.querySelectorAll('.chamber-picks[data-name="create"] input:checked'),
    ].map((i) => i.value);
    await api("/users", {
      method: "POST",
      body: JSON.stringify({
        fullName: fd.get("fullName"),
        email: fd.get("email") || undefined,
        phone: fd.get("phone") || undefined,
        password: fd.get("password") || undefined,
        role: fd.get("role"),
        chamberIds,
      }),
    });
    await renderUsers();
  });

  el.querySelectorAll("[data-toggle]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const locking = btn.dataset.active === "true";
      if (locking && !window.confirm("Lock this account? They will be signed out of login until unlocked.")) {
        return;
      }
      await api(`/users/${btn.dataset.toggle}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !locking }),
      });
      await renderUsers();
    });
  });

  el.querySelectorAll("[data-assign]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const box = document.getElementById("assign-box");
      const selected = String(btn.dataset.selected || "")
        .split(",")
        .filter(Boolean);
      const user = users.find((u) => u.id === btn.dataset.assign);
      box.hidden = false;
      box.innerHTML = `
        <strong>Assign chambers — ${user?.fullName || ""}</strong>
        ${chamberChecks("assign", selected)}
        <div class="row-actions" style="margin-top:10px">
          <button type="button" id="save-assign">Save assignment</button>
          <button type="button" class="ghost" id="cancel-assign">Cancel</button>
        </div>`;
      document.getElementById("cancel-assign").onclick = () => {
        box.hidden = true;
        box.innerHTML = "";
      };
      document.getElementById("save-assign").onclick = async () => {
        const chamberIds = [
          ...box.querySelectorAll('.chamber-picks[data-name="assign"] input:checked'),
        ].map((i) => i.value);
        await api(`/users/${btn.dataset.assign}`, {
          method: "PATCH",
          body: JSON.stringify({ chamberIds }),
        });
        await renderUsers();
      };
    });
  });
}

async function renderChambers() {
  const el = document.getElementById("view-chambers");
  const [chambers, notify] = await Promise.all([
    api("/chambers"),
    api("/notify/status").catch(() => null),
  ]);
  el.innerHTML = `
    <div class="bar"><h2>Chambers</h2></div>
    ${
      notify
        ? `<p class="muted">Notify gateway: SMS <code>${notify.smsProvider}</code> · WA <code>${notify.whatsappProvider}</code> · mode <strong>${notify.mode}</strong> (set credentials in .env to go live).</p>`
        : ""
    }
    <form id="create-chamber" class="card form-inline">
      <label><span>Name</span><input name="name" required /></label>
      <label><span>Address</span><input name="address" /></label>
      <label><span>Fee (BDT)</span><input name="feeBdt" type="number" /></label>
      <label><span>Pad accent</span><input name="padAccent" type="color" value="#0b5f4b" /></label>
      <label><span>Paper</span>
        <select name="paperDefault">
          <option value="a5">A5</option>
          <option value="a4">A4</option>
        </select>
      </label>
      <label><span>Logo URL</span><input name="logoUrl" placeholder="https://… or data:" /></label>
      <div class="field-action"><span>Action</span><button type="submit">Add chamber</button></div>
    </form>
    <table>
      <thead><tr><th>Name</th><th>Address</th><th>Fee</th><th>Pad</th><th>Active</th><th></th></tr></thead>
      <tbody>
        ${chambers
          .map(
            (c) => `<tr data-id="${c.id}">
            <td>${c.name}</td>
            <td>${c.address || "—"}</td>
            <td>${c.feeBdt ?? "—"}</td>
            <td>
              <span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${c.padAccent || "#0b5f4b"};vertical-align:middle"></span>
              ${c.paperDefault || "a5"}${c.logoUrl ? " · logo" : ""}
            </td>
            <td>${c.isActive ? "yes" : "no"}</td>
            <td><button type="button" class="edit-chamber secondary" data-id="${c.id}">Edit branding</button></td>
          </tr>`
          )
          .join("")}
      </tbody>
    </table>
    <div id="chamber-edit" class="card" hidden style="margin-top:12px"></div>`;

  document.getElementById("create-chamber").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api("/chambers", {
      method: "POST",
      body: JSON.stringify({
        name: fd.get("name"),
        address: fd.get("address") || undefined,
        feeBdt: fd.get("feeBdt") ? Number(fd.get("feeBdt")) : undefined,
        padAccent: fd.get("padAccent") || undefined,
        paperDefault: fd.get("paperDefault") || "a5",
        logoUrl: fd.get("logoUrl") || undefined,
      }),
    });
    await renderChambers();
  });

  el.querySelectorAll(".edit-chamber").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = chambers.find((x) => x.id === btn.dataset.id);
      if (!c) return;
      const box = document.getElementById("chamber-edit");
      box.hidden = false;
      box.innerHTML = `
        <h3>Pad branding — ${c.name}</h3>
        <form id="patch-chamber" class="form-inline">
          <label><span>Accent</span><input name="padAccent" type="color" value="${c.padAccent || "#0b5f4b"}" /></label>
          <label><span>Paper</span>
            <select name="paperDefault">
              <option value="a5" ${(c.paperDefault || "a5") === "a5" ? "selected" : ""}>A5</option>
              <option value="a4" ${c.paperDefault === "a4" ? "selected" : ""}>A4</option>
            </select>
          </label>
          <label><span>Logo URL</span><input name="logoUrl" value="${(c.logoUrl || "").replace(/"/g, "&quot;")}" style="min-width:240px" /></label>
          <label><span>Phone</span><input name="phone" value="${(c.phone || "").replace(/"/g, "&quot;")}" /></label>
          <label><span>Hours</span><input name="hours" value="${(c.hours || "").replace(/"/g, "&quot;")}" /></label>
          <div class="field-action"><span>Action</span><button type="submit">Save branding</button></div>
        </form>`;
      document.getElementById("patch-chamber").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.target);
        await api(`/chambers/${c.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            padAccent: fd.get("padAccent") || undefined,
            paperDefault: fd.get("paperDefault") || "a5",
            logoUrl: String(fd.get("logoUrl") || ""),
            phone: fd.get("phone") || undefined,
            hours: fd.get("hours") || undefined,
          }),
        });
        await renderChambers();
      });
    });
  });
}

async function renderMedicines(q = "", filter = "all") {
  const el = document.getElementById("view-medicines");
  const isSuper = state.user.role === "SUPER_ADMIN";
  const activeQs =
    filter === "active" ? "&active=true" : filter === "locked" ? "&active=false" : "";
  const data = await api(`/medicines?q=${encodeURIComponent(q)}&take=80${activeQs}`);
  el.innerHTML = `
    <div class="bar">
      <h2>Drug KB ${isSuper ? "· Super Admin ranking" : ""}</h2>
      <form id="med-search" class="form-inline">
        <label><span>Search</span><input name="q" value="${q.replace(/"/g, "&quot;")}" placeholder="Brand / generic" /></label>
        <label><span>Show</span>
          <select name="filter">
            <option value="all" ${filter === "all" ? "selected" : ""}>All</option>
            <option value="active" ${filter === "active" ? "selected" : ""}>Searchable</option>
            <option value="locked" ${filter === "locked" ? "selected" : ""}>Locked from search</option>
          </select>
        </label>
        <div class="field-action"><span>Action</span><button type="submit">Search</button></div>
      </form>
    </div>
    <p class="muted">Doctor search order: <code>boost_score DESC</code>, then <code>search_rank ASC</code>, then brand.
      <strong>Lock</strong> hides a medicine from every doctor search (they can type the brand forever — no hit).
      ${isSuper ? "Only SUPER_ADMIN can save ranking / locks." : "View only for ADMIN."}</p>
    ${
      isSuper
        ? `<div class="bar" style="margin:8px 0">
            <button type="button" id="dgda-sync" class="secondary">Sync DGDA pack → Postgres</button>
            <span id="dgda-sync-msg" class="muted small"></span>
          </div>
          <p class="muted small">Upserts from <code>dgda-drugs.js</code> (or <code>DGDA_DRUGS_PATH</code>). Preserves your boost/rank/lock values.</p>`
        : ""
    }
    <p class="muted">Showing ${data.items.length} of ${data.total}</p>
    <table>
      <thead>
        <tr>
          <th>Brand</th><th>Generic</th><th>Strength</th><th>Company</th>
          <th>Boost</th><th>Rank</th><th>Search</th>${isSuper ? "<th></th>" : ""}
        </tr>
      </thead>
      <tbody>
        ${data.items
          .map(
            (m) => `<tr data-id="${m.id}" class="${m.isActive ? "" : "is-locked-row"}">
            <td>${m.brand}</td>
            <td>${m.generic}</td>
            <td>${m.strength || ""}</td>
            <td>${m.company || ""}</td>
            <td>${
              isSuper
                ? `<input class="boost" type="number" value="${m.boostScore}" />`
                : m.boostScore
            }</td>
            <td>${
              isSuper
                ? `<input class="rank" type="number" value="${m.searchRank}" />`
                : m.searchRank
            }</td>
            <td>${m.isActive ? '<span class="badge ok">Visible</span>' : '<span class="badge bad">Locked</span>'}</td>
            ${
              isSuper
                ? `<td class="row-actions">
                    <button type="button" class="save-rank secondary">Save rank</button>
                    <button type="button" class="toggle-lock" data-active="${m.isActive}">${
                      m.isActive ? "Lock" : "Unlock"
                    }</button>
                  </td>`
                : ""
            }
          </tr>`
          )
          .join("")}
      </tbody>
    </table>`;

  document.getElementById("med-search").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await renderMedicines(String(fd.get("q") || ""), String(fd.get("filter") || "all"));
  });

  if (isSuper) {
    const syncBtn = document.getElementById("dgda-sync");
    const syncMsg = document.getElementById("dgda-sync-msg");
    if (syncBtn) {
      syncBtn.addEventListener("click", async () => {
        syncBtn.disabled = true;
        syncMsg.textContent = "Syncing… (large packs take a while)";
        try {
          const res = await api("/medicines/dgda-sync", { method: "POST" });
          syncMsg.textContent = `Done — created ${res.created}, updated ${res.updated} (file has ${res.totalInFile}).`;
          await renderMedicines(q, filter);
        } catch (err) {
          syncMsg.textContent = err.message || "Sync failed";
        } finally {
          syncBtn.disabled = false;
        }
      });
    }
    el.querySelectorAll(".save-rank").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const tr = btn.closest("tr");
        const id = tr.dataset.id;
        const boostScore = Number(tr.querySelector(".boost").value);
        const searchRank = Number(tr.querySelector(".rank").value);
        await api(`/medicines/${id}/ranking`, {
          method: "PATCH",
          body: JSON.stringify({ boostScore, searchRank }),
        });
        btn.textContent = "Saved";
        setTimeout(() => (btn.textContent = "Save rank"), 800);
      });
    });
    el.querySelectorAll(".toggle-lock").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const tr = btn.closest("tr");
        const id = tr.dataset.id;
        const locking = btn.dataset.active === "true";
        if (
          locking &&
          !window.confirm(
            "Lock this medicine from doctor search? Doctors will not find it no matter what they type."
          )
        ) {
          return;
        }
        await api(`/medicines/${id}/ranking`, {
          method: "PATCH",
          body: JSON.stringify({ isActive: !locking }),
        });
        await renderMedicines(q, filter);
      });
    });
  }
}

async function renderOtpLogs(q = "") {
  const el = document.getElementById("view-otp");
  const rows = await api(`/auth/otp/logs?take=80&q=${encodeURIComponent(q)}`);
  el.innerHTML = `
    <div class="bar">
      <h2>OTP support log</h2>
      <form id="otp-search" class="form-inline">
        <label><span>Search</span><input name="q" value="${q.replace(/"/g, "&quot;")}" placeholder="Phone / email / name / code" /></label>
        <div class="field-action"><span>Action</span><button type="submit">Search</button></div>
      </form>
    </div>
    <p class="muted">
      When a doctor or patient says they never got the code, look up the row and read the <strong>OTP</strong> column.
      Codes go to <strong>SMS</strong> and also <strong>email</strong> when an address is on file (dry-run until providers are configured).
    </p>
    <table>
      <thead>
        <tr>
          <th>When</th>
          <th>Recipient</th>
          <th>OTP</th>
          <th>Channels</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${
          rows.length
            ? rows
                .map((r) => {
                  const channels = [
                    r.smsOk || r.smsProvider
                      ? `SMS ${r.smsDryRun ? "(dry-run)" : "sent"}${r.smsError ? " · fail" : ""}`
                      : null,
                    r.emailSkipped
                      ? "Email skipped (none on file)"
                      : r.email
                        ? `Email ${r.emailDryRun ? "(dry-run)" : r.emailOk ? "sent" : "fail"}`
                        : null,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  const status = r.consumedAt
                    ? "used"
                    : r.active
                      ? "active"
                      : r.expired
                        ? "expired"
                        : "—";
                  return `<tr class="${r.active ? "is-active-otp" : ""}">
                    <td>${new Date(r.createdAt).toLocaleString()}</td>
                    <td>
                      <div>${r.recipientName || "—"} <span class="muted small">${r.role || ""}</span></div>
                      <div class="muted small">${r.phone || "—"}</div>
                      <div class="muted small">${r.email || "no email"}</div>
                    </td>
                    <td><code class="otp-code">${r.code}</code></td>
                    <td class="small">${channels}</td>
                    <td>${status}</td>
                  </tr>`;
                })
                .join("")
            : `<tr><td colspan="5" class="muted">No OTP sends yet — use doctor login “Send OTP”.</td></tr>`
        }
      </tbody>
    </table>`;

  document.getElementById("otp-search").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await renderOtpLogs(String(fd.get("q") || ""));
  });
}

async function renderLibrary() {
  const el = document.getElementById("view-library");
  const items = await api("/library?take=200");
  el.innerHTML = `
    <div class="bar">
      <h2>Doctor library</h2>
      <button type="button" id="lib-refresh" class="secondary">Refresh</button>
    </div>
    <p class="muted">Publish guidelines, 3D anatomy kits, case studies, journals, and how-tos. Doctors see them under Library (+ interactive Anatomy studio).</p>
    <div class="card">
      <form id="lib-form" class="stack">
        <div class="row">
          <label><span>Kind</span>
            <select name="kind" required>
              <option value="GUIDELINE">Guideline</option>
              <option value="ANATOMY">Anatomy</option>
              <option value="CASE_STUDY">Case study</option>
              <option value="JOURNAL">Journal</option>
              <option value="HOWTO">How-to</option>
            </select>
          </label>
          <label><span>Title</span><input name="title" required placeholder="e.g. Hypertension quick start" /></label>
          <label><span>Cover accent</span><input name="coverAccent" type="color" value="#0b5f4b" /></label>
        </div>
        <label><span>Summary</span><input name="summary" required placeholder="One-line teaser for the card" /></label>
        <label><span>Body (markdown-ish)</span><textarea name="body" rows="8" required placeholder="# Heading&#10;&#10;- bullet&#10;- bullet"></textarea></label>
        <div class="row">
          <label><span>Tags (comma)</span><input name="tags" placeholder="hypertension, guideline" /></label>
          <label><span>Source / PDF URL</span><input name="sourceUrl" placeholder="https://…" /></label>
          <label><span>Author</span><input name="author" placeholder="Case / journal author" /></label>
          <label><span>Source label</span><input name="sourceLabel" placeholder="Journal or pack name" /></label>
        </div>
        <div class="row">
          <label><span>3D kit (anatomy)</span>
            <select name="modelKit">
              <option value="">—</option>
              <option value="heart">heart</option>
              <option value="coronary">coronary</option>
              <option value="lungs">lungs</option>
              <option value="abdomen">abdomen</option>
              <option value="brain">brain</option>
            </select>
          </label>
          <label><span>Sort</span><input name="sortOrder" type="number" value="100" /></label>
          <label class="check"><input name="published" type="checkbox" checked /> Published</label>
        </div>
        <button type="submit">Publish article</button>
        <p id="lib-form-error" class="error" hidden></p>
      </form>
    </div>
    <table>
      <thead>
        <tr>
          <th>Kind</th>
          <th>Title</th>
          <th>Published</th>
          <th>Updated</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${
          items.length
            ? items
                .map(
                  (item) => `<tr data-id="${item.id}">
            <td><code>${item.kind}</code></td>
            <td>
              <strong>${item.title}</strong>
              <div class="muted small">${item.summary || ""}</div>
            </td>
            <td>${item.published ? "yes" : "draft"}</td>
            <td class="small">${new Date(item.updatedAt).toLocaleString()}</td>
            <td>
              <button type="button" class="secondary" data-toggle-pub="${item.published ? "0" : "1"}">
                ${item.published ? "Unpublish" : "Publish"}
              </button>
              <button type="button" class="ghost" data-delete="1">Delete</button>
            </td>
          </tr>`
                )
                .join("")
            : `<tr><td colspan="5" class="muted">No library items yet — seed or publish above.</td></tr>`
        }
      </tbody>
    </table>`;

  document.getElementById("lib-refresh")?.addEventListener("click", () => void renderLibrary());
  document.getElementById("lib-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("lib-form-error");
    errEl.hidden = true;
    const fd = new FormData(e.target);
    const tags = String(fd.get("tags") || "")
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    try {
      const meta = {};
      const author = String(fd.get("author") || "").trim();
      const sourceLabel = String(fd.get("sourceLabel") || "").trim();
      const modelKit = String(fd.get("modelKit") || "").trim();
      const sourceUrl = String(fd.get("sourceUrl") || "").trim();
      if (author) meta.author = author;
      if (sourceLabel) meta.source = sourceLabel;
      if (modelKit) meta.modelKit = modelKit;
      if (sourceUrl) {
        meta.previewUrl = sourceUrl;
        meta.downloadUrl = sourceUrl;
      }
      await api("/library", {
        method: "POST",
        body: JSON.stringify({
          kind: fd.get("kind"),
          title: fd.get("title"),
          summary: fd.get("summary"),
          body: fd.get("body"),
          tags,
          coverAccent: fd.get("coverAccent") || "#0b5f4b",
          sourceUrl: sourceUrl || undefined,
          meta: Object.keys(meta).length ? meta : undefined,
          sortOrder: Number(fd.get("sortOrder") || 100),
          published: fd.get("published") === "on",
        }),
      });
      await renderLibrary();
    } catch (err) {
      errEl.textContent = err.message || String(err);
      errEl.hidden = false;
    }
  });

  el.querySelectorAll("[data-toggle-pub]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.closest("tr")?.dataset.id;
      if (!id) return;
      try {
        await api(`/library/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ published: btn.dataset.togglePub === "1" }),
        });
        await renderLibrary();
      } catch (err) {
        alert(err.message || String(err));
      }
    });
  });

  el.querySelectorAll("[data-delete]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.closest("tr")?.dataset.id;
      if (!id || !window.confirm("Delete this library article?")) return;
      try {
        await api(`/library/${id}`, { method: "DELETE" });
        await renderLibrary();
      } catch (err) {
        alert(err.message || String(err));
      }
    });
  });
}

async function renderSyncConflicts(filter = "open") {
  const el = document.getElementById("view-sync");
  const data = await api(`/sync/conflicts?take=80&status=${encodeURIComponent(filter)}`);
  const rows = data.conflicts || [];
  el.innerHTML = `
    <div class="bar">
      <h2>Sync conflict board</h2>
      <select id="sync-conflict-filter">
        <option value="open" ${filter === "open" ? "selected" : ""}>Open</option>
        <option value="acknowledged" ${filter === "acknowledged" ? "selected" : ""}>Acknowledged</option>
        <option value="closed" ${filter === "closed" ? "selected" : ""}>Closed</option>
        <option value="all" ${filter === "all" ? "selected" : ""}>All</option>
      </select>
      <button type="button" class="secondary" id="sync-conflicts-refresh">Refresh</button>
    </div>
    <p class="muted">LWW / server-wins cases from sync push. Acknowledge or close with a note after reviewing multi-device data. Idempotent Rx acks are not listed.</p>
    <table>
      <thead>
        <tr>
          <th>When</th>
          <th>Status</th>
          <th>Kind</th>
          <th>Entity</th>
          <th>Reason</th>
          <th>Admin</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${
          rows.length
            ? rows
                .map(
                  (r) => `<tr data-id="${r.id}">
            <td>${new Date(r.createdAt).toLocaleString()}</td>
            <td><strong>${r.status || "open"}</strong></td>
            <td><code>${r.resolution || "—"}</code></td>
            <td>${r.entityType || "—"} <code class="small">${(r.entityId || "").slice(0, 8)}</code></td>
            <td class="small">${r.reason || ""}</td>
            <td class="small">${r.adminNote || "—"}<div class="muted">${r.resolvedBy?.fullName || ""}</div></td>
            <td>
              <button type="button" class="secondary" data-resolve="acknowledged">Ack</button>
              <button type="button" data-resolve="closed">Close</button>
              ${r.status !== "open" ? `<button type="button" class="ghost" data-resolve="open">Reopen</button>` : ""}
            </td>
          </tr>`
                )
                .join("")
            : `<tr><td colspan="7" class="muted">No cases for this filter.</td></tr>`
        }
      </tbody>
    </table>`;
  document.getElementById("sync-conflicts-refresh")?.addEventListener("click", () => {
    void renderSyncConflicts(document.getElementById("sync-conflict-filter")?.value || "open");
  });
  document.getElementById("sync-conflict-filter")?.addEventListener("change", (e) => {
    void renderSyncConflicts(e.target.value);
  });
  el.querySelectorAll("[data-resolve]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.closest("tr")?.dataset.id;
      if (!id) return;
      const status = btn.dataset.resolve;
      const note = window.prompt(
        status === "closed" ? "Close note (optional)" : "Acknowledge note (optional)",
        ""
      );
      if (note === null) return;
      try {
        await api(`/sync/conflicts/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ status, note: note || undefined }),
        });
        await renderSyncConflicts(document.getElementById("sync-conflict-filter")?.value || "open");
      } catch (err) {
        alert(err.message || String(err));
      }
    });
  });
}

async function renderAudit() {
  const el = document.getElementById("view-audit");
  const rows = await api("/audit?take=100");
  el.innerHTML = `
    <div class="bar"><h2>Audit log</h2></div>
    <table>
      <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
      <tbody>
        ${rows
          .map(
            (r) => `<tr>
            <td>${new Date(r.createdAt).toLocaleString()}</td>
            <td>${r.actor?.fullName || "—"} <span class="muted small">${r.actor?.role || ""}</span></td>
            <td>${r.action}</td>
            <td>${r.entityType} ${r.entityId || ""}</td>
          </tr>`
          )
          .join("")}
      </tbody>
    </table>`;
}

bootSession();
