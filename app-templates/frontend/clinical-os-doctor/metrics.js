/**
 * Clinical OS — Phase D workbench instrumentation (local only)
 * Tracks visit duration, keystrokes, and funnel events for doctor UX tuning.
 */
(function (global) {
  const KEY = "clinicalos.metrics.v1";

  function blankSession() {
    return {
      startedAt: null,
      patientId: null,
      keystrokes: 0,
      events: [],
    };
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return { sessions: [], lifetime: {} };
      return JSON.parse(raw);
    } catch {
      return { sessions: [], lifetime: {} };
    }
  }

  function saveStore(store) {
    try {
      localStorage.setItem(KEY, JSON.stringify(store));
    } catch {
      /* quota */
    }
  }

  let session = blankSession();

  function bumpLifetime(event) {
    const store = loadStore();
    store.lifetime = store.lifetime || {};
    store.lifetime[event] = (store.lifetime[event] || 0) + 1;
    saveStore(store);
  }

  function startVisit(patientId) {
    session = {
      startedAt: Date.now(),
      patientId: patientId || null,
      keystrokes: 0,
      events: [{ t: 0, event: "patient_open", patientId }],
    };
    bumpLifetime("patient_open");
  }

  function track(event, props) {
    if (!event) return;
    // Post-sign / ambient events should not open a ghost visit session.
    const ambient = /^(share_|chamber_switch)/.test(event);
    if (!session.startedAt) {
      if (ambient) {
        bumpLifetime(event);
        return;
      }
      startVisit(props?.patientId || null);
    }
    const entry = {
      t: Date.now() - session.startedAt,
      event,
      ...(props || {}),
    };
    session.events.push(entry);
    bumpLifetime(event);
  }

  function noteKeystroke() {
    if (!session.startedAt) return;
    session.keystrokes += 1;
  }

  function endVisit(extra) {
    if (!session.startedAt) return null;
    const durationMs = Date.now() - session.startedAt;
    const summary = {
      patientId: session.patientId,
      durationMs,
      keystrokes: session.keystrokes,
      events: session.events.slice(),
      endedAt: new Date().toISOString(),
      ...(extra || {}),
    };
    const store = loadStore();
    store.sessions = [summary, ...(store.sessions || [])].slice(0, 50);
    saveStore(store);
    session = blankSession();
    return summary;
  }

  function report() {
    const store = loadStore();
    const sessions = store.sessions || [];
    const signed = sessions.filter((s) =>
      (s.events || []).some((e) => e.event === "sign")
    );
    const durations = signed.map((s) => s.durationMs).filter((n) => n > 0);
    const median = (arr) => {
      if (!arr.length) return null;
      const a = arr.slice().sort((x, y) => x - y);
      const mid = Math.floor(a.length / 2);
      return a.length % 2 ? a[mid] : Math.round((a[mid - 1] + a[mid]) / 2);
    };
    const reuse = signed.filter((s) =>
      (s.events || []).some((e) =>
        ["template_apply", "partial_rerx", "chronic_add", "favorite_add"].includes(e.event)
      )
    ).length;
    return {
      visitsRecorded: sessions.length,
      signedVisits: signed.length,
      medianSignMs: median(durations),
      avgKeystrokesSigned: signed.length
        ? Math.round(signed.reduce((n, s) => n + (s.keystrokes || 0), 0) / signed.length)
        : null,
      reuseRate: signed.length ? Math.round((reuse / signed.length) * 100) : null,
      lifetime: store.lifetime || {},
      lastSession: sessions[0] || null,
      live: session.startedAt
        ? {
            patientId: session.patientId,
            elapsedMs: Date.now() - session.startedAt,
            keystrokes: session.keystrokes,
            events: session.events.length,
          }
        : null,
    };
  }

  function formatReport() {
    const r = report();
    const lines = [
      "Clinical OS · Phase D metrics",
      `Signed visits: ${r.signedVisits} / ${r.visitsRecorded} recorded`,
      `Median open→sign: ${r.medianSignMs != null ? Math.round(r.medianSignMs / 1000) + "s" : "—"}`,
      `Avg keystrokes (signed): ${r.avgKeystrokesSigned ?? "—"}`,
      `Reuse (template/re-Rx/chronic/fav): ${r.reuseRate != null ? r.reuseRate + "%" : "—"}`,
    ];
    if (r.live) {
      lines.push(
        `Live visit: ${Math.round(r.live.elapsedMs / 1000)}s · ${r.live.keystrokes} keys · ${r.live.events} events`
      );
    }
    const life = Object.entries(r.lifetime || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([k, v]) => `  ${k}: ${v}`)
      .join("\n");
    if (life) lines.push("Lifetime counts:\n" + life);
    return lines.join("\n");
  }

  function resetAll() {
    localStorage.removeItem(KEY);
    session = blankSession();
  }

  global.ClinicalOSMetrics = {
    startVisit,
    track,
    noteKeystroke,
    endVisit,
    report,
    formatReport,
    resetAll,
  };
})(window);
