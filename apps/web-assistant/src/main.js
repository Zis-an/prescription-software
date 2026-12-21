import { applyUiLocale, loadLocale, saveLocale, t } from "./i18n.js";
import { mountSectionTips } from "./section-tip.js";
import { enableVoiceFields, teachNameFix } from "./voice-field.js";

let uiLocale = loadLocale();

/** Resolve API at call time — Electron injects CLINICAL_OS_API_URL after first paint. */
function apiBase() {
  if (typeof window !== "undefined" && window.CLINICAL_OS_API_URL) {
    return String(window.CLINICAL_OS_API_URL).replace(/\/$/, "");
  }
  // Dev: same-origin Vite proxy (avoids desktop “Failed to fetch” / PNA to :3001).
  if (import.meta.env.DEV) return "/api";
  if (import.meta.env.VITE_API_URL) {
    return String(import.meta.env.VITE_API_URL).replace(/\/$/, "");
  }
  return "http://127.0.0.1:3001";
}

let token = localStorage.getItem("cos.assistant.token") || "";
let me = null;
let orgPublic = {
  features: {
    patientRegister: true,
    queue: true,
    dictation: true,
  },
  maintenanceMode: false,
  bannerMessage: "",
};

function applyOrgBanner() {
  const el = document.getElementById("org-banner");
  if (!el) return;
  const text =
    orgPublic.bannerMessage ||
    (orgPublic.maintenanceMode
      ? "Clinic maintenance mode is on — some actions may be locked by Super Admin."
      : "");
  if (!text) {
    el.className = "";
    el.textContent = "";
    return;
  }
  el.textContent = text;
  el.className = `show${orgPublic.maintenanceMode ? " maint" : ""}`;
}

function applyOrgLocks() {
  applyOrgBanner();
  const createBtn = document.querySelector("#create-patient button[type='submit']");
  const addBtn = document.querySelector("#add-form button[type='submit']");
  if (createBtn) {
    createBtn.disabled = orgPublic.features.patientRegister === false;
    createBtn.title =
      orgPublic.features.patientRegister === false
        ? "Patient registration locked by Super Admin"
        : "";
  }
  if (addBtn) {
    addBtn.disabled = orgPublic.features.queue === false;
    addBtn.title =
      orgPublic.features.queue === false
        ? "Queue intake locked by Super Admin"
        : "";
  }
  document.querySelectorAll(".voice-mic").forEach((btn) => {
    if (orgPublic.features.dictation === false) {
      btn.hidden = true;
    }
  });
}

async function loadOrgPublic() {
  try {
    const res = await fetch(`${apiBase()}/org/public`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error("org public failed");
    const body = await res.json();
    orgPublic = {
      features: {
        patientRegister: body.features?.patientRegister !== false,
        queue: body.features?.queue !== false,
        dictation: body.features?.dictation !== false,
      },
      maintenanceMode: body.maintenanceMode === true,
      bannerMessage: typeof body.bannerMessage === "string" ? body.bannerMessage : "",
    };
    if (body.brand?.color) {
      document.documentElement.style.setProperty("--accent", body.brand.color);
    }
  } catch {
    /* keep defaults */
  }
  applyOrgLocks();
}

(function syncBadge() {
  const el = document.getElementById("sync-badge");
  if (!el) return;
  async function tick() {
    try {
      const h = await fetch(`${apiBase()}/health`, { signal: AbortSignal.timeout(2000) });
      if (!h.ok) throw new Error("down");
      el.textContent = "Online";
      el.style.color = "#b7e8d6";
    } catch {
      el.textContent = "Offline";
      el.style.color = "#ffd0cb";
    }
  }
  tick();
  setInterval(tick, 8000);
})();

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${apiBase()}${path}`, { ...options, headers, cache: "no-store" });
  if (res.status === 401 && !String(path).startsWith("/auth/login")) {
    logout();
    throw new Error("Session expired — sign in again");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(err.message || res.statusText);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Invalid API response for ${path}: ${text.trim().slice(0, 80) || "(empty)"}`);
  }
}

function showLoggedOut() {
  me = null;
  token = "";
  localStorage.removeItem("cos.assistant.token");
  document.getElementById("login").hidden = false;
  document.getElementById("desk").hidden = true;
  const headerUser = document.getElementById("header-user");
  if (headerUser) headerUser.hidden = true;
  const who = document.getElementById("who");
  if (who) who.textContent = "";
}

function logout() {
  showLoggedOut();
  const err = document.getElementById("login-error");
  if (err) {
    err.hidden = true;
    err.textContent = "";
  }
}

async function boot() {
  if (!token) return;
  try {
    me = await api("/auth/me");
    if (!["ASSISTANT", "ADMIN", "SUPER_ADMIN", "DOCTOR"].includes(me.role)) {
      throw new Error("Assistant access required");
    }
    document.getElementById("login").hidden = true;
    document.getElementById("desk").hidden = false;
    document.getElementById("who").textContent = `${me.fullName} · ${me.role}`;
    const headerUser = document.getElementById("header-user");
    if (headerUser) headerUser.hidden = false;
    await refreshChambers();
    await loadOrgPublic();
    await refreshQueue();
    enableVoiceFields(document);
    applyOrgLocks();
    // Prefill seeded Karim for the clinic-day demo loop
    const pq = document.getElementById("pq");
    if (pq?.value) await fillPatients(pq.value).catch(() => {});
  } catch {
    showLoggedOut();
  }
}

/** Reload chamber dropdown (new assigns from doctor web/desktop). Keeps current selection when still valid. */
async function refreshChambers() {
  const sel = document.getElementById("chamber");
  if (!sel) return;
  const prev = sel.value;
  const chambers = await api("/chambers");
  const list = Array.isArray(chambers) ? chambers : Array.isArray(chambers?.items) ? chambers.items : [];
  sel.innerHTML = list.map((c) => `<option value="${c.id}">${c.name}</option>`).join("");
  if (prev && list.some((c) => c.id === prev)) {
    sel.value = prev;
  } else if (list[0]?.id) {
    sel.value = list[0].id;
  }
}

document.getElementById("logout")?.addEventListener("click", () => logout());

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const err = document.getElementById("login-error");
  err.hidden = true;
  try {
    const data = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: fd.get("email"), password: fd.get("password") }),
    });
    token = data.accessToken;
    localStorage.setItem("cos.assistant.token", token);
    await boot();
  } catch (ex) {
    err.textContent = ex.message;
    err.hidden = false;
  }
});

let queueRows = [];

function statusLabel(status) {
  const s = String(status || "").toLowerCase();
  if (s === "current") return t(uiLocale, "statusWithDoctor");
  if (s === "done") return t(uiLocale, "statusDone");
  if (s === "skipped") return t(uiLocale, "statusDone");
  return t(uiLocale, "statusWaiting");
}

function nextWaitingName(rows) {
  const next = rows.find((r) => String(r.status).toLowerCase() === "waiting");
  return next?.patient?.name || "";
}

function queueAction(r) {
  const s = String(r.status || "").toLowerCase();
  if (s === "waiting") {
    return `<button type="button" class="secondary" data-id="${r.id}" data-status="current">${t(uiLocale, "btnWithDoctor")}</button>`;
  }
  if (s === "current") {
    return `<button type="button" data-id="${r.id}" data-status="done">${t(uiLocale, "btnDone")}</button>`;
  }
  return "";
}

async function refreshQueue() {
  const chamberId = document.getElementById("chamber").value;
  if (!chamberId) return;
  const rows = await api(`/queue?chamberId=${chamberId}`);
  queueRows = Array.isArray(rows) ? rows : [];
  const waiting = queueRows.filter((r) => String(r.status).toLowerCase() === "waiting").length;
  const withDoctor = queueRows.filter((r) => String(r.status).toLowerCase() === "current").length;
  const count = document.getElementById("queue-count");
  if (count) {
    count.textContent =
      uiLocale === "bn"
        ? `${waiting} জন অপেক্ষমাণ · ${withDoctor} জন ডাক্তারের কাছে`
        : `${waiting} waiting · ${withDoctor} with doctor`;
  }
  document.getElementById("queue-body").innerHTML = queueRows
    .map(
      (r) => `<tr>
      <td>${r.serial}</td>
      <td>${r.patient.name}</td>
      <td>${r.patient.phone || "—"}</td>
      <td>${r.feeBdt ?? "—"}</td>
      <td>${statusLabel(r.status)}</td>
      <td>
        <div class="actions">
          ${queueAction(r)}
        </div>
      </td>
    </tr>`
    )
    .join("");

  document.querySelectorAll("#queue-body button").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await api(`/queue/${btn.dataset.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: btn.dataset.status }),
      });
      await refreshQueue();
    });
  });
}

document.getElementById("refresh").addEventListener("click", () => {
  void (async () => {
    await refreshChambers().catch(() => {});
    await refreshQueue();
  })();
});
document.getElementById("chamber").addEventListener("change", () => {
  void refreshQueue();
});

// Keep chamber list fresh when doctor assigns/de-assigns (web + Electron).
(function watchChambers() {
  let last = 0;
  const pull = () => {
    if (!token || document.getElementById("desk")?.hidden) return;
    const now = Date.now();
    if (now - last < 2000) return;
    last = now;
    void refreshChambers()
      .then(() => refreshQueue())
      .catch(() => {});
  };
  window.addEventListener("focus", pull);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") pull();
  });
  window.setInterval(pull, 10000);
})();

function refreshUiChrome() {
  applyUiLocale(uiLocale);
  mountSectionTips(document, () => uiLocale);
  const voiceBtn = document.getElementById("use-voice");
  if (voiceBtn) {
    voiceBtn.textContent = document.body.classList.contains("voice-on")
      ? t(uiLocale, "voiceOff")
      : t(uiLocale, "useVoice");
  }
}

document.getElementById("ui-locale")?.addEventListener("change", (e) => {
  uiLocale = saveLocale(e.target.value);
  refreshUiChrome();
  void refreshQueue().catch(() => {});
});

async function fillPatients(q) {
  const query = (q || "").trim();
  if (query.length < 2) return;
  const raw = await api(`/patients?q=${encodeURIComponent(query)}&take=40&page=1`);
  const patients = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
  const today = new Map(queueRows.map((r) => [r.patientId || r.patient?.id, r]));
  const needle = query.toLowerCase();
  const ranked = [...patients].sort((a, b) => {
    const rank = (p) => {
      const status = String(today.get(p.id)?.status || "").toLowerCase();
      const name = String(p.name || "").toLowerCase();
      const phone = String(p.phone || "");
      let score = 0;
      if (status === "done" || status === "skipped") score += 4;
      if (!(name.startsWith(needle) || phone.includes(query))) score += 2;
      return score;
    };
    return rank(a) - rank(b);
  });
  const select = document.getElementById("patient");
  select.innerHTML = ranked
    .map((p) => {
      const row = today.get(p.id);
      const age = p.ageYears != null ? `${p.ageYears} y` : "";
      const status = row ? statusLabel(row.status) : "";
      const bits = [p.name, p.phone || "no phone", age, status].filter(Boolean);
      return `<option value="${p.id}">${bits.join(" · ")}</option>`;
    })
    .join("");
  const preferred = ranked.find((p) => String(today.get(p.id)?.status || "").toLowerCase() !== "done") || ranked[0];
  if (preferred) select.value = preferred.id;
}

let searchTimer;
document.getElementById("pq").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    fillPatients(e.target.value).catch(() => {});
  }, 250);
});

document.getElementById("create-patient").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (orgPublic.features.patientRegister === false) {
    document.getElementById("create-msg").textContent =
      "Patient registration is locked by Super Admin";
    return;
  }
  if (orgPublic.features.queue === false) {
    document.getElementById("create-msg").textContent =
      "Queue intake is locked by Super Admin";
    return;
  }
  const fd = new FormData(e.target);
  const msg = document.getElementById("create-msg");
  msg.textContent = "";
  try {
    const ageRaw = fd.get("ageYears");
    const chamberId = document.getElementById("chamber")?.value;
    if (!chamberId) {
      msg.textContent = "Pick a chamber first.";
      return;
    }
    const created = await api("/patients", {
      method: "POST",
      body: JSON.stringify({
        name: fd.get("name"),
        phone: fd.get("phone") || undefined,
        ageYears: ageRaw ? Number(ageRaw) : undefined,
        sex: fd.get("sex") || undefined,
        chamberId,
      }),
    });
    // Instant doctor visibility: create also assigns today’s serial for this chamber.
    const queued = await api("/queue", {
      method: "POST",
      body: JSON.stringify({
        chamberId,
        patientId: created.id,
      }),
    });
    e.target.reset();
    await refreshQueue();
    const next = nextWaitingName(queueRows);
    msg.textContent = next
      ? `Serial ${queued.serial} given for ${created.name}. Next waiting: ${next}.`
      : `Serial ${queued.serial} given for ${created.name}.`;
  } catch (ex) {
    msg.textContent = ex.message;
  }
});

document.getElementById("add-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (orgPublic.features.queue === false) {
    return alert("Queue intake is locked by Super Admin");
  }
  const fd = new FormData(e.target);
  const patientId = document.getElementById("patient").value;
  const chamberId = document.getElementById("chamber").value;
  if (!patientId) return alert("Select a patient");
  try {
    await api("/queue", {
      method: "POST",
      body: JSON.stringify({
        chamberId,
        patientId,
        feeBdt: Number(fd.get("feeBdt")) || undefined,
        vitalsJson: {
          bp: fd.get("bp") || undefined,
          pulse: fd.get("pulse") || undefined,
        },
      }),
    });
    e.target.reset();
    document.getElementById("pq").value = "";
    document.getElementById("patient").innerHTML = "";
    await refreshQueue();
    const desk = document.getElementById("desk-msg");
    const next = nextWaitingName(queueRows);
    if (desk) desk.textContent = next ? `Serial given. Next waiting: ${next}.` : "Serial given.";
  } catch (ex) {
    alert(ex instanceof Error ? ex.message : "Could not add to queue");
  }
});

document.getElementById("use-voice")?.addEventListener("click", () => {
  const on = document.body.classList.toggle("voice-on");
  const btn = document.getElementById("use-voice");
  if (btn) btn.textContent = on ? t(uiLocale, "voiceOff") : t(uiLocale, "useVoice");
});

document.getElementById("save-name-spelling")?.addEventListener("click", () => {
  const nameEl = document.querySelector('#create-patient input[name="name"]');
  const msg = document.getElementById("create-msg");
  const heard = String(nameEl?.dataset?.voiceLastHeard || "").trim();
  const wanted = String(nameEl?.value || "").trim();
  if (!heard) {
    if (msg) msg.textContent = "Use Mic on Name first, then edit if needed, then Save spelling.";
    return;
  }
  if (!wanted) {
    if (msg) msg.textContent = "Type the correct name in the Name field.";
    return;
  }
  if (heard.toLowerCase() === wanted.toLowerCase()) {
    if (msg) msg.textContent = "Name already matches what the mic wrote — nothing to teach.";
    return;
  }
  teachNameFix(heard, wanted);
  // Also teach word-by-word when lengths match (e.g. Murshid Hossain → Morshed Hossain)
  const hw = heard.split(/\s+/);
  const ww = wanted.split(/\s+/);
  if (hw.length === ww.length) {
    for (let i = 0; i < hw.length; i++) {
      if (hw[i].toLowerCase() !== ww[i].toLowerCase()) teachNameFix(hw[i], ww[i]);
    }
  }
  if (msg) msg.textContent = `Spelling saved: “${heard}” → “${wanted}”. Next Mic on this PC will prefer that.`;
});

refreshUiChrome();
void loadOrgPublic().then(() => boot());
