const KEY = "clinicalos.metrics.v1";

type Session = {
  startedAt: number | null;
  patientId: string | null;
  keystrokes: number;
  events: Array<Record<string, unknown>>;
};

function blank(): Session {
  return { startedAt: null, patientId: null, keystrokes: 0, events: [] };
}

function loadStore(): { sessions: Session[]; lifetime: Record<string, number> } {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{"sessions":[],"lifetime":{}}');
  } catch {
    return { sessions: [], lifetime: {} };
  }
}

function saveStore(store: { sessions: Session[]; lifetime: Record<string, number> }) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

let session = blank();

function bumpLifetime(event: string) {
  const store = loadStore();
  store.lifetime[event] = (store.lifetime[event] || 0) + 1;
  saveStore(store);
}

export function startVisit(patientId: string | null) {
  session = {
    startedAt: Date.now(),
    patientId,
    keystrokes: 0,
    events: [{ t: 0, event: "patient_open", patientId }],
  };
  bumpLifetime("patient_open");
}

export function track(event: string, props?: Record<string, unknown>) {
  if (!event) return;
  const ambient = /^(share_|chamber_switch)/.test(event);
  if (!session.startedAt) {
    if (ambient) {
      bumpLifetime(event);
      return;
    }
    startVisit((props?.patientId as string) || null);
  }
  session.events.push({
    t: Date.now() - (session.startedAt || Date.now()),
    event,
    ...(props || {}),
  });
  bumpLifetime(event);
}

export function noteKeystroke() {
  if (!session.startedAt) return;
  session.keystrokes += 1;
}

export function endVisit(extra?: Record<string, unknown>) {
  if (!session.startedAt) return null;
  const durationMs = Date.now() - session.startedAt;
  const finished = {
    ...session,
    endedAt: Date.now(),
    durationMs,
    ...(extra || {}),
  };
  const store = loadStore();
  store.sessions = [finished as Session, ...store.sessions].slice(0, 40);
  saveStore(store);
  bumpLifetime("sign");
  session = blank();
  return finished;
}

export function report(): string {
  const store = loadStore();
  const last = store.sessions[0];
  const life = store.lifetime || {};
  const lines = [
    `Lifetime: open=${life.patient_open || 0} sign=${life.sign || 0} template=${life.template_apply || 0}`,
    `Last visit: ${
      last?.startedAt
        ? `${Math.round(((last as { durationMs?: number }).durationMs || 0) / 1000)}s · keys=${last.keystrokes}`
        : "—"
    }`,
  ];
  return lines.join("\n");
}

export function resetMetrics() {
  localStorage.removeItem(KEY);
  session = blank();
}
