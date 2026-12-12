/**
 * Clinical OS — shared chrome, toasts, keyboard UX helpers + sync chip
 */
(function (global) {
  function $(sel, root = document) {
    return root.querySelector(sel);
  }

  function toast(message, type = "ok", ms = 2800) {
    let root = $("#toast-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "toast-root";
      document.body.appendChild(root);
    }
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.setAttribute("role", "status");
    el.textContent = message;
    root.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(6px)";
      el.style.transition = "160ms ease";
      setTimeout(() => el.remove(), 180);
    }, ms);
  }

  function formatPhone(p) {
    if (!p) return "—";
    return p;
  }

  function ageSex(p) {
    if (!p) return "";
    const sex = p.sex === "female" ? "F" : p.sex === "male" ? "M" : "—";
    return `${p.ageYears}y · ${sex}`;
  }

  function syncLabel() {
    if (global.ClinicalOSSync) return ClinicalOSSync.labelForChip();
    const db = ClinicalOSDB.ensure();
    return db.session.syncState === "online" ? "Online · synced" : "Offline";
  }

  function syncDotClass(status) {
    if (!status) return "";
    if (status.state === "online" && status.pendingOps === 0) return "ok";
    if (status.state === "syncing") return "syncing";
    return "warn";
  }

  function renderChrome(active) {
    const db = ClinicalOSDB.ensure();
    const chamber = ClinicalOSDB.activeChamber();
    const doctor = db.doctor;
    const sync = syncLabel();

    const header = document.createElement("header");
    header.className = "app-header";
    header.innerHTML = `
      <div class="brand" aria-label="Clinical OS">
        <div class="brand-mark" aria-hidden="true">
          <img src="assets/logo.svg" alt="" width="32" height="32" />
        </div>
        <div class="brand-text">
          <strong>Clinical OS</strong>
          <span>Unified Clinical Practice</span>
        </div>
      </div>
      <nav class="nav" aria-label="Primary">
        <a href="workbench.html" data-nav="workbench">Workbench</a>
        <a href="patients.html" data-nav="patients">Patients</a>
        <a href="queue.html" data-nav="queue">Queue</a>
      </nav>
      <div class="header-meta">
        <div class="chamber-pill" id="chamber-pill">
          <label class="chamber-switch" title="Active chamber">
            <span class="chamber-switch-label">Chamber</span>
            <select id="chamber-switch" aria-label="Active chamber">
              ${(db.chambers || [chamber])
                .map(
                  (c) =>
                    `<option value="${c.id}" ${
                      c.id === chamber.id ? "selected" : ""
                    }>${c.name}</option>`
                )
                .join("")}
            </select>
          </label>
          <span>${doctor.name} · BM&amp;DC ${doctor.bmdc}</span>
        </div>
        <div class="status-chip" id="sync-chip" title="Online / offline sync">
          <span class="dot" aria-hidden="true"></span>
          <span id="sync-chip-label">${sync}</span>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" id="sync-now-btn" style="color:#dff7ee;border-color:rgba(255,255,255,.28)">Sync now</button>
        <a class="btn btn-sm btn-ghost" href="login.html" style="color:#dff7ee;border-color:rgba(255,255,255,.28)">Sign out</a>
      </div>
    `;

    header.querySelectorAll("[data-nav]").forEach((a) => {
      if (a.getAttribute("data-nav") === active) a.classList.add("active");
    });

    const chamberSelect = header.querySelector("#chamber-switch");
    chamberSelect?.addEventListener("change", () => {
      const id = chamberSelect.value;
      if (global.ClinicalOSApiClient?.isAuthed?.()) {
        ClinicalOSApiClient.setActiveChamberId(id);
      } else if (global.ClinicalOSDB?.setActiveChamber) {
        ClinicalOSDB.setActiveChamber(id);
      }
      if (global.ClinicalOSMetrics) ClinicalOSMetrics.track("chamber_switch", { chamberId: id });
      toast(`Chamber: ${chamberSelect.selectedOptions[0]?.textContent || id}`, "ok");
      if (typeof global.ClinicalOSApp.onChamberChange === "function") {
        global.ClinicalOSApp.onChamberChange(id);
      }
    });

    document.body.prepend(header);

    const chip = header.querySelector("#sync-chip");
    const label = header.querySelector("#sync-chip-label");
    const syncBtn = header.querySelector("#sync-now-btn");

    if (global.ClinicalOSSync) {
      ClinicalOSSync.subscribe((st) => {
        if (label) label.textContent = ClinicalOSSync.labelForChip(st);
        if (chip) {
          chip.dataset.state = st.state;
          chip.title = st.message || ClinicalOSSync.labelForChip(st);
          chip.classList.toggle("is-online", st.state === "online" && st.pendingOps === 0);
          chip.classList.toggle("is-pending", st.pendingOps > 0);
          chip.classList.toggle("is-offline", st.state === "offline");
        }
      });
      syncBtn?.addEventListener("click", async () => {
        toast("Syncing…", "ok", 1200);
        const result = await ClinicalOSSync.flush();
        if (result.error) toast(result.error, "err");
        else if (result.remaining)
          toast(`Still pending · ${result.remaining} (retry)`, "warn");
        else {
          const pulled = result.pull?.merged || 0;
          const conflicts = (result.conflicts || []).length;
          const bits = [];
          if (result.flushed) bits.push(`pushed ${result.flushed}`);
          if (pulled) bits.push(`pulled ${pulled}`);
          if (conflicts) bits.push(`${conflicts} conflict note(s)`);
          toast(bits.length ? `Synced · ${bits.join(", ")}` : "Already in sync", "ok");
        }
      });
    }
  }

  function isTypingTarget(el) {
    if (!el) return false;
    const tag = el.tagName || "";
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return true;
    return !!el.isContentEditable;
  }

  function bindGlobalKeys() {
    document.addEventListener("keydown", (e) => {
      const typing = isTypingTarget(e.target);

      if (e.key === "/" && !typing) {
        e.preventDefault();
        const search = document.querySelector("[data-global-search]");
        if (search) search.focus();
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (typeof global.ClinicalOSApp.onPatientPicker === "function") {
          global.ClinicalOSApp.onPatientPicker();
        } else {
          location.href = "patients.html";
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "q") {
        e.preventDefault();
        if (typeof global.ClinicalOSApp.onQueuePicker === "function") {
          global.ClinicalOSApp.onQueuePicker();
        } else {
          location.href = "queue.html";
        }
      }

      if (e.key === "?" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (typeof global.ClinicalOSApp.onShortcutHelp === "function") {
          global.ClinicalOSApp.onShortcutHelp();
        }
      }
    });
  }

  function requireSession() {
    if (ClinicalOSDB.hydrate) {
      void ClinicalOSDB.hydrate().then(() => {
        if (global.ClinicalOSApiClient?.isAuthed()) {
          const session = ClinicalOSApiClient.getSession();
          if (session) ClinicalOSApiClient.hydrateLocalDemo(session);
        }
      });
    } else {
      ClinicalOSDB.ensure();
      if (global.ClinicalOSApiClient?.isAuthed()) {
        const session = ClinicalOSApiClient.getSession();
        if (session) ClinicalOSApiClient.hydrateLocalDemo(session);
      }
    }
  }

  function initSyncEngine() {
    if (!global.ClinicalOSSync) return;
    const start = () => ClinicalOSSync.start(8000);
    if (ClinicalOSDB.hydrate) void ClinicalOSDB.hydrate().then(start);
    else start();
  }

  function wireSignOut(header) {
    const link = header.querySelector('a[href="login.html"]');
    if (!link) return;
    link.addEventListener("click", (e) => {
      if (global.ClinicalOSApiClient) {
        e.preventDefault();
        ClinicalOSApiClient.logout();
        toast("Signed out", "ok");
        location.href = "login.html";
      }
    });
  }

  function initPage(activeNav) {
    requireSession();
    if (activeNav) {
      renderChrome(activeNav);
      const header = document.querySelector(".app-header");
      if (header) wireSignOut(header);
    }
    bindGlobalKeys();
    initSyncEngine();
  }

  /** Prefer API-backed data when doctor JWT is present. */
  function useApi() {
    return !!(global.ClinicalOSApiClient && ClinicalOSApiClient.isAuthed());
  }

  global.ClinicalOSApp = {
    $,
    toast,
    formatPhone,
    ageSex,
    renderChrome,
    initPage,
    syncDotClass,
    useApi,
    isTypingTarget,
    /** Workbench (or page) may assign: onPatientPicker, onQueuePicker, onShortcutHelp */
    onPatientPicker: null,
    onQueuePicker: null,
    onShortcutHelp: null,
    onChamberChange: null,
  };
})(window);
