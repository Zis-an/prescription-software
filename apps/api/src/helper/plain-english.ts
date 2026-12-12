/**
 * Maps technical failure text into short, non-tech English.
 */

export type PlainFinding = {
  code: string;
  title: string;
  plain: string;
  whatToDo: string;
  severity: "ok" | "warn" | "bad";
};

type Rule = {
  code: string;
  test: (t: string) => boolean;
  title: string;
  plain: string;
  whatToDo: string;
  severity: "ok" | "warn" | "bad";
};

const RULES: Rule[] = [
  {
    code: "migration",
    test: (t) =>
      /migration|prisma.?migrate|_prisma_migrations|p3009|p3018|schema.?drift|db push/i.test(t),
    title: "Database setup is incomplete",
    plain:
      "The clinic database was not fully prepared for this version of Clinical OS. It is like installing new shelves but leaving some bolts missing.",
    whatToDo: "Ask Super Admin / IT to run the database update (migrations) on the server, then try again.",
    severity: "bad",
  },
  {
    code: "db_unreachable",
    test: (t) =>
      /p1001|can't reach database|cannot reach database|econnrefused.*5432|database.*refused|postgres/i.test(
        t
      ),
    title: "Clinic database is not reachable",
    plain:
      "The app cannot talk to the patient database right now. The filing cabinet is locked or the power is off.",
    whatToDo: "Check that the database computer/service is running. Call Super Admin if you are unsure.",
    severity: "bad",
  },
  {
    code: "network",
    test: (t) =>
      /failed to fetch|networkerror|network request failed|load failed|err_connection|econnrefused|offline|unreachable|timeout|aborted/i.test(
        t
      ),
    title: "No connection to the clinic server",
    plain:
      "This PC could not reach the Clinical OS server. Usually Wi‑Fi, cable, or the server PC being off.",
    whatToDo: "Check internet/Wi‑Fi, confirm the server is on, then tap Sync now. Work can continue offline and upload later.",
    severity: "warn",
  },
  {
    code: "cors",
    test: (t) => /cors|access-control-allow-origin|blocked by cors/i.test(t),
    title: "Browser security blocked the request",
    plain:
      "The browser refused to let this page talk to the server (a safety lock). Doctors usually avoid this by using the desktop app.",
    whatToDo: "Prefer the Clinical OS desktop app. If you must use the browser, ask IT to allow this address in server CORS settings.",
    severity: "warn",
  },
  {
    code: "auth",
    test: (t) => /401|unauthorized|session expired|jwt|token|sign in again/i.test(t),
    title: "You need to sign in again",
    plain: "Your login ticket expired or was rejected. The app no longer trusts this session.",
    whatToDo: "Sign out, request a fresh OTP, and sign in. Then tap Sync now.",
    severity: "warn",
  },
  {
    code: "forbidden",
    test: (t) => /403|forbidden|not allowed|insufficient/i.test(t),
    title: "This account cannot do that action",
    plain: "Your role is not allowed to perform this step (like an assistant trying to sign a prescription).",
    whatToDo: "Use a doctor account for prescribing, or ask Admin to adjust permissions.",
    severity: "warn",
  },
  {
    code: "not_found",
    test: (t) => /\b404\b|not found|p2025|no .* found/i.test(t),
    title: "The record or page was not found",
    plain: "The app looked for something that is missing — deleted, never created, or a wrong link.",
    whatToDo: "Refresh the list, search again, or recreate the patient/queue entry. Tell Admin the exact screen if it keeps happening.",
    severity: "warn",
  },
  {
    code: "http_method",
    test: (t) => /405|method not allowed|cannot (get|post|patch|put|delete)|wrong (http )?method/i.test(t),
    title: "Wrong type of server request",
    plain:
      "The app used the wrong kind of request (for example GET when the server expected POST). That is a software wiring problem, not something you typed wrong.",
    whatToDo: "Note the screen and action you pressed, then call Super Admin / IT with that exact message.",
    severity: "bad",
  },
  {
    code: "validation",
    test: (t) =>
      /should not exist|must be|whitelist|validation|bad request|400|property .* should/i.test(t),
    title: "The server rejected the data format",
    plain:
      "The app sent information in a shape the server does not accept (extra or missing fields). Often a version mismatch between desktop and server.",
    whatToDo: "Update the desktop app and ask Admin to confirm the API is the same version. Retry Sync now afterward.",
    severity: "warn",
  },
  {
    code: "rate_limit",
    test: (t) => /429|too many requests|rate limit/i.test(t),
    title: "Too many requests too quickly",
    plain: "The server asked you to slow down — like dialling the same number too many times.",
    whatToDo: "Wait about a minute, then try once more. Avoid hammering Sync now repeatedly.",
    severity: "warn",
  },
  {
    code: "server",
    test: (t) => /\b500\b|\b502\b|\b503\b|internal server error|prisma|exception/i.test(t),
    title: "The clinic server hit an internal error",
    plain: "The server started the work but crashed mid-way. Your PC is usually fine; the server needs attention.",
    whatToDo: "Retry once. If it fails again, call Super Admin and read them the red error text.",
    severity: "bad",
  },
  {
    code: "port_in_use",
    test: (t) => /eaddrinuse|address already in use|port .* in use/i.test(t),
    title: "Server port is already taken",
    plain: "Two programs are trying to use the same door number on the server PC. Only one can listen at a time.",
    whatToDo: "Ask IT to stop the extra Clinical OS / Node process and start the API once.",
    severity: "bad",
  },
  {
    code: "sync_conflict",
    test: (t) => /conflict|lww|dead.?letter|outbox/i.test(t),
    title: "Two copies of the same data disagree",
    plain: "This PC and the cloud both changed the same patient/Rx. Clinical OS paused automatic overwrite to protect you.",
    whatToDo: "Open Conflicts, choose Keep local or Use cloud carefully, then Sync now.",
    severity: "warn",
  },
  {
    code: "mic",
    test: (t) => /microphone|media permission|speechrecognition|not-allowed|permission denied.*mic/i.test(t),
    title: "Microphone is blocked",
    plain: "Headset dictation cannot hear you because Windows or the app blocked the mic.",
    whatToDo: "Allow Clinical OS under Windows Settings → Privacy → Microphone, plug in the headset, then press Mic again.",
    severity: "warn",
  },
];

export function translateTechnicalText(raw: string): PlainFinding[] {
  const t = String(raw || "").trim();
  if (!t) return [];
  const hits: PlainFinding[] = [];
  const seen = new Set<string>();
  for (const rule of RULES) {
    if (!rule.test(t) || seen.has(rule.code)) continue;
    seen.add(rule.code);
    hits.push({
      code: rule.code,
      title: rule.title,
      plain: rule.plain,
      whatToDo: rule.whatToDo,
      severity: rule.severity,
    });
  }
  if (!hits.length) {
    hits.push({
      code: "unknown",
      title: "Something unexpected happened",
      plain:
        "We could not match this to a common clinic issue. The technical text is still useful for IT.",
      whatToDo: "Copy the message, note which screen you were on, and call Super Admin / helpdesk.",
      severity: "warn",
    });
  }
  return hits;
}

export function findingsToPlainReport(
  doctorName: string,
  findings: PlainFinding[],
  extras: string[] = []
): { content: string; steps: string[] } {
  if (!findings.length) {
    return {
      content: `${doctorName}, a quick check found nothing obvious. If something still feels wrong, say which screen failed and any red text you saw.`,
      steps: ["Retry the action once", "Tap Sync now if data looks stale", "Call Super Admin if it repeats"],
    };
  }

  const worst = findings.some((f) => f.severity === "bad")
    ? "needs attention"
    : "can usually be fixed in a few steps";

  const body = findings
    .map(
      (f, i) =>
        `${i + 1}. ${f.title}\n   In plain English: ${f.plain}\n   What to do: ${f.whatToDo}`
    )
    .join("\n\n");

  const extraBlock = extras.length ? `\n\nAlso noticed on this PC:\n${extras.map((e) => `• ${e}`).join("\n")}` : "";

  return {
    content: `${doctorName}, I checked the system. Overall this ${worst}.\n\n${body}${extraBlock}`,
    steps: findings.map((f) => f.whatToDo),
  };
}
