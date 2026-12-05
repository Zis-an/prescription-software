/**
 * Clinical OS — Online / Offline sync engine
 *
 * - Outbox → POST /sync/push (conflict-aware)
 * - Pull → GET /sync/pull?since=cursor (multi-device / reconnect)
 * - Protects local entities that still have pending outbox ops
 * - LWW merge for patients/queue; signed Rx merge by id
 */
(function (global) {
  const OUTBOX_KEY = "clinicalos.sync.outbox.v1";
  const META_KEY = "clinicalos.sync.meta.v1";
  const CONFLICTS_KEY = "clinicalos.sync.conflicts.v1";
  const listeners = new Set();

  function apiBase() {
    if (global.CLINICAL_OS_API_URL) return String(global.CLINICAL_OS_API_URL).replace(/\/$/, "");
    const meta = document.querySelector('meta[name="clinical-os-api"]');
    if (meta && meta.content) return String(meta.content).replace(/\/$/, "");
    return "http://localhost:3001";
  }

  let outboxCache = null;
  let outboxHydrated = false;

  function hasDesktopDb() {
    return !!(global.clinicalOSDesktop && clinicalOSDesktop.localDbGetOutbox);
  }

  function loadOutbox() {
    if (outboxCache) return outboxCache.slice();
    try {
      return JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function saveOutbox(items) {
    outboxCache = items.slice();
    try {
      localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
    if (hasDesktopDb()) {
      const rows = items.map((op) => ({
        id: op.id,
        payload: JSON.stringify(op),
        createdAt: op.createdAt || new Date().toISOString(),
      }));
      void clinicalOSDesktop.localDbSetOutbox(rows);
    }
  }

  async function hydrateOutbox() {
    if (outboxHydrated) return loadOutbox();
    outboxHydrated = true;
    if (hasDesktopDb()) {
      try {
        const rows = await clinicalOSDesktop.localDbGetOutbox();
        if (rows && rows.length) {
          outboxCache = rows.map((r) => {
            try {
              return JSON.parse(r.payload);
            } catch {
              return { id: r.id, type: "unknown", payload: r.payload, createdAt: r.createdAt };
            }
          });
          return outboxCache.slice();
        }
        const legacy = JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]");
        if (legacy.length) {
          outboxCache = legacy;
          saveOutbox(legacy);
        }
      } catch (err) {
        console.warn("Outbox hydrate from encrypted DB failed", err);
      }
    }
    return loadOutbox();
  }

  function loadMeta() {
    try {
      return JSON.parse(localStorage.getItem(META_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveMeta(meta) {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
    if (global.clinicalOSDesktop?.localDbSet) {
      void clinicalOSDesktop.localDbSet(META_KEY, JSON.stringify(meta));
    }
  }

  function loadConflicts() {
    try {
      return JSON.parse(localStorage.getItem(CONFLICTS_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function saveConflicts(rows) {
    const trimmed = (rows || []).slice(0, 40);
    localStorage.setItem(CONFLICTS_KEY, JSON.stringify(trimmed));
  }

  function rememberConflicts(rows) {
    if (!rows || !rows.length) return;
    const next = [...rows.map((c) => ({ ...c, seenAt: new Date().toISOString() })), ...loadConflicts()];
    saveConflicts(next);
  }

  function uuid() {
    if (global.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "op-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }

  function authHeaders() {
    const token =
      localStorage.getItem("cos.sync.token") ||
      localStorage.getItem("cos.doctor.token") ||
      localStorage.getItem("cos.admin.token") ||
      "";
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

  let status = {
    state: "offline",
    pendingOps: 0,
    lastSyncedAt: null,
    lastPullAt: null,
    lastError: null,
    lastConflicts: 0,
    message: "Starting sync…",
    apiReachable: false,
  };

  function emit() {
    status.pendingOps = loadOutbox().length;
    const meta = loadMeta();
    if (meta.lastSyncedAt) status.lastSyncedAt = meta.lastSyncedAt;
    if (meta.lastPullAt) status.lastPullAt = meta.lastPullAt;
    status.lastConflicts = loadConflicts().filter((c) => c.resolution === "server_wins").length;
    listeners.forEach((fn) => {
      try {
        fn({ ...status });
      } catch (_) {
        /* ignore */
      }
    });
    if (global.ClinicalOSDB && ClinicalOSDB.ensure) {
      const db = ClinicalOSDB.ensure();
      db.session.syncState = status.state === "online" && status.pendingOps === 0 ? "online" : "offline";
      db.session.syncPending = status.pendingOps;
      db.session.syncMessage = status.message;
      ClinicalOSDB.save(db);
    }
    if (global.clinicalOSDesktop && clinicalOSDesktop.reportSyncStatus) {
      clinicalOSDesktop.reportSyncStatus({
        state: status.state,
        pendingOps: status.pendingOps,
        lastSyncedAt: status.lastSyncedAt,
        message: status.message,
      });
    }
  }

  function getStatus() {
    status.pendingOps = loadOutbox().length;
    return { ...status };
  }

  function subscribe(fn) {
    listeners.add(fn);
    fn(getStatus());
    return () => listeners.delete(fn);
  }

  function pendingEntityKeys() {
    const keys = new Set();
    loadOutbox().forEach((op) => {
      const p = op.payload || {};
      if (op.type === "patient.upsert" && p.id) keys.add(`patient:${p.id}`);
      if (op.type === "queue.upsert" && p.id) keys.add(`queue:${p.id}`);
      if (op.type === "prescription.sign" && p.id) keys.add(`rx:${p.id}`);
    });
    return keys;
  }

  function enqueue(type, payload) {
    const items = loadOutbox();
    const op = {
      id: uuid(),
      type,
      payload,
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    items.push(op);
    saveOutbox(items);
    status.message =
      status.state === "online"
        ? `Queued ${items.length} pending — syncing…`
        : `Offline · ${items.length} pending`;
    emit();
    if (status.apiReachable) {
      flush().catch(() => {});
    }
    return op.id;
  }

  async function probe() {
    const base = apiBase();
    if (!base) {
      status.apiReachable = false;
      return false;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      status.apiReachable = false;
      return false;
    }
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 2500);
      const res = await fetch(`${base}/health`, { signal: ctrl.signal });
      clearTimeout(t);
      status.apiReachable = res.ok;
      return res.ok;
    } catch {
      status.apiReachable = false;
      return false;
    }
  }

  function mapServerPatient(p) {
    return {
      id: p.id,
      name: p.name,
      nameBn: p.nameBn || "",
      ageYears: p.ageYears,
      sex: p.sex || "",
      phone: p.phone || "",
      allergies: p.allergies || [],
      conditions: p.conditions || [],
      lastVisit: p.updatedAt ? String(p.updatedAt).slice(0, 10) : "",
      updatedAt: p.updatedAt,
      _source: "sync",
    };
  }

  function mapServerRx(rx) {
    return {
      id: rx.id,
      patientId: rx.patientId,
      chamberId: rx.chamberId,
      status: String(rx.status || "").toLowerCase(),
      version: rx.version || 1,
      chiefComplaint: rx.chiefComplaint || "",
      diagnosis: rx.diagnosis || "",
      advice: rx.advice || "",
      adviceBn: rx.adviceBn || "",
      followUpDate: rx.followUpDate || "",
      authoredOn: rx.signedAt || rx.createdAt || new Date().toISOString(),
      signedAt: rx.signedAt,
      shareToken: rx.shareToken,
      verifyCode: rx.verifyCode,
      updatedAt: rx.updatedAt,
      medications: (rx.lines || []).map((l, i) => ({
        drugId: l.medicineId || `line-${i}`,
        medicineId: l.medicineId || undefined,
        brand: l.brand,
        generic: l.generic || "",
        strength: l.strength || "",
        dose: l.dose || "",
        frequency: l.frequency || "",
        durationDays: parseInt(String(l.duration || "").replace(/\D/g, ""), 10) || undefined,
        duration: l.duration || "",
        instruction: l.instructions || "",
        instructionBn: l.instructionsBn || "",
      })),
      _source: "sync",
    };
  }

  function mapServerQueue(row) {
    return {
      id: row.id,
      serial: row.serial,
      patientId: row.patientId || row.patient?.id,
      chamberId: row.chamberId,
      status: row.status,
      feeBdt: row.feeBdt,
      vitals: row.vitalsJson || null,
      updatedAt: row.updatedAt,
      checkedInAt: row.createdAt
        ? new Date(row.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
        : "—",
      _source: "sync",
    };
  }

  function stampMs(value) {
    if (!value) return 0;
    const t = new Date(value).getTime();
    return Number.isNaN(t) ? 0 : t;
  }

  /**
   * Merge server pull into ClinicalOSDB.
   * Skips entities that still have pending outbox ops (protect offline edits).
   */
  function applyPull(bundle) {
    if (!global.ClinicalOSDB?.ensure) {
      return { merged: 0, skippedPending: 0, conflicts: [] };
    }
    const db = ClinicalOSDB.ensure();
    const pending = pendingEntityKeys();
    const localConflicts = [];
    let merged = 0;
    let skippedPending = 0;

    (bundle.patients || []).forEach((sp) => {
      const key = `patient:${sp.id}`;
      if (pending.has(key)) {
        skippedPending += 1;
        return;
      }
      const idx = (db.patients || []).findIndex((p) => p.id === sp.id);
      const mapped = mapServerPatient(sp);
      if (idx < 0) {
        db.patients.push(mapped);
        merged += 1;
        return;
      }
      const local = db.patients[idx];
      if (stampMs(sp.updatedAt) >= stampMs(local.updatedAt || local.lastVisit)) {
        if (local._dirty && stampMs(local.updatedAt) > stampMs(sp.updatedAt)) {
          localConflicts.push({
            entityType: "Patient",
            entityId: sp.id,
            reason: "Local dirty patient kept (newer than pull)",
            resolution: "client_kept",
          });
          return;
        }
        db.patients[idx] = { ...local, ...mapped };
        merged += 1;
      }
    });

    (bundle.prescriptions || []).forEach((sr) => {
      const key = `rx:${sr.id}`;
      if (pending.has(key)) {
        skippedPending += 1;
        return;
      }
      const mapped = mapServerRx(sr);
      const idx = (db.prescriptions || []).findIndex((r) => r.id === sr.id);
      if (idx < 0) {
        db.prescriptions.unshift(mapped);
        merged += 1;
        return;
      }
      // Signed Rx: server copy wins (immutable source of truth)
      db.prescriptions[idx] = { ...db.prescriptions[idx], ...mapped };
      merged += 1;
    });

    (bundle.queue || []).forEach((sq) => {
      const key = sq.id ? `queue:${sq.id}` : null;
      if (key && pending.has(key)) {
        skippedPending += 1;
        return;
      }
      const mapped = mapServerQueue(sq);
      const list = db.queue || [];
      let idx = -1;
      if (sq.id) idx = list.findIndex((q) => q.id === sq.id);
      if (idx < 0) {
        idx = list.findIndex(
          (q) =>
            q.patientId === mapped.patientId &&
            q.chamberId === mapped.chamberId &&
            Number(q.serial) === Number(mapped.serial)
        );
      }
      if (idx < 0) {
        list.push(mapped);
        merged += 1;
      } else if (stampMs(sq.updatedAt) >= stampMs(list[idx].updatedAt)) {
        list[idx] = { ...list[idx], ...mapped };
        merged += 1;
      }
      db.queue = list;
    });

    ClinicalOSDB.save(db);
    if (localConflicts.length) rememberConflicts(localConflicts);
    return { merged, skippedPending, conflicts: localConflicts };
  }

  async function pull() {
    const ok = await probe();
    if (!ok) {
      status.state = "offline";
      status.message = `Offline · ${loadOutbox().length} pending`;
      emit();
      return { pulled: false, reason: "offline" };
    }

    const token =
      localStorage.getItem("cos.sync.token") || localStorage.getItem("cos.doctor.token") || "";
    if (!token) {
      // Local-demo mode: push-only when possible; skip authenticated pull
      return { pulled: false, reason: "no-token" };
    }

    status.state = "syncing";
    status.message = "Pulling server changes…";
    emit();

    const meta = loadMeta();
    const since = meta.pullCursor || meta.lastPullAt || "";
    const qs = since ? `?since=${encodeURIComponent(since)}&take=100` : "?take=100";

    try {
      const res = await fetch(`${apiBase()}/sync/pull${qs}`, {
        headers: authHeaders(),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: res.statusText }));
        throw new Error(err.message || "Sync pull failed");
      }
      const body = await res.json();
      const applied = applyPull(body);
      const now = body.cursor || body.serverTime || new Date().toISOString();
      saveMeta({
        ...meta,
        lastPullAt: now,
        pullCursor: now,
        lastPullMerged: applied.merged,
      });
      status.lastPullAt = now;
      status.state = "online";
      status.message =
        applied.merged || applied.skippedPending
          ? `Online · pulled ${applied.merged} (skipped ${applied.skippedPending} pending)`
          : "Online · synced";
      status.lastError = null;
      emit();
      return { pulled: true, ...applied, cursor: now };
    } catch (err) {
      status.lastError = err.message || String(err);
      status.state = status.apiReachable ? "online" : "offline";
      status.message = `Pull failed · ${status.lastError}`;
      emit();
      return { pulled: false, error: status.lastError };
    }
  }

  async function flush() {
    const items = loadOutbox();
    if (!items.length) {
      const pullResult = await pull();
      if (!pullResult.pulled && pullResult.reason === "offline") {
        return { flushed: 0, remaining: 0, pulled: false };
      }
      if (!status.lastError) {
        status.state = "online";
        status.message = status.message || "Online · synced";
      }
      emit();
      return { flushed: 0, remaining: 0, pull: pullResult };
    }

    const ok = await probe();
    if (!ok) {
      status.state = "offline";
      status.message = `Offline · ${items.length} pending`;
      emit();
      return { flushed: 0, remaining: items.length };
    }

    status.state = "syncing";
    status.message = `Syncing ${items.length} op(s)…`;
    emit();

    try {
      const res = await fetch(`${apiBase()}/sync/push`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ ops: items }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: res.statusText }));
        throw new Error(err.message || "Sync push failed");
      }

      const body = await res.json();
      const acked = new Set(body.ackedIds || []);
      const remaining = items.filter((op) => !acked.has(op.id));
      const failed = (body.errors || []).map((e) => e.id);
      remaining.forEach((op) => {
        if (failed.includes(op.id)) op.attempts = (op.attempts || 0) + 1;
      });
      saveOutbox(remaining);

      if (body.conflicts?.length) rememberConflicts(body.conflicts);

      const now = body.serverTime || new Date().toISOString();
      saveMeta({
        ...loadMeta(),
        lastSyncedAt: now,
        lastAckCount: acked.size,
        lastConflictCount: (body.conflicts || []).length,
      });
      status.lastSyncedAt = now;
      status.lastError = body.errors && body.errors.length ? body.errors[0].message : null;
      status.state = "online";
      status.message = remaining.length
        ? `Online · ${remaining.length} pending (retry)`
        : body.conflicts?.length
          ? `Online · synced (${body.conflicts.length} conflict note(s))`
          : "Online · synced";
      emit();

      // After successful push, pull peer-device changes
      const pullResult = await pull();
      return {
        flushed: acked.size,
        remaining: remaining.length,
        conflicts: body.conflicts || [],
        pull: pullResult,
      };
    } catch (err) {
      status.state = "offline";
      status.lastError = err.message || String(err);
      status.message = `Sync failed · ${items.length} pending`;
      emit();
      return { flushed: 0, remaining: items.length, error: status.lastError };
    }
  }

  async function tick() {
    await flush();
  }

  function start(intervalMs) {
    const ms = intervalMs || 8000;
    void hydrateOutbox().then(() => tick());
    const id = setInterval(tick, ms);
    global.addEventListener("online", () => tick());
    global.addEventListener("offline", () => {
      status.state = "offline";
      status.apiReachable = false;
      status.message = `Offline · ${loadOutbox().length} pending`;
      emit();
    });
    return () => clearInterval(id);
  }

  function labelForChip(s) {
    const st = s || getStatus();
    if (st.state === "syncing") return `Syncing · ${st.pendingOps}`;
    if (st.state === "online" && st.pendingOps === 0) {
      return st.lastConflicts ? `Online · ${st.lastConflicts} conflict(s)` : "Online · synced";
    }
    if (st.state === "online") return `Online · ${st.pendingOps} pending`;
    return st.pendingOps ? `Offline · ${st.pendingOps} pending` : "Offline";
  }

  global.ClinicalOSSync = {
    enqueue,
    flush,
    pull,
    applyPull,
    tick,
    start,
    subscribe,
    getStatus,
    labelForChip,
    hydrateOutbox,
    loadConflicts,
    clearConflicts: () => saveConflicts([]),
    apiBase,
    OUTBOX_KEY,
  };
})(window);
