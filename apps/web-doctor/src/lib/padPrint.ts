/** PadRender print bridge — same contract as clinical-os-doctor/pad-print.js */

import { loadDoctorSignature } from "./doctorSignature";
import {
  formatDurationDays,
  formatFrequency,
  freqLocaleFromPad,
} from "./frequency";

type PadCtx = {
  patient: Record<string, unknown> | null;
  meds: Array<Record<string, unknown>>;
  diagnosis?: string;
  advice?: string;
  adviceBn?: string;
  complaint?: string;
  followUp?: string;
  chamber?: Record<string, unknown> | null;
  doctor?: Record<string, unknown> | null;
  queueRow?: Record<string, unknown> | null;
  rxMeta?: Record<string, unknown> | null;
  paper?: string;
  locale?: string;
};

declare global {
  interface Window {
    PadRender?: {
      mount: (
        host: HTMLElement,
        html: string,
        payload: unknown,
        labels: unknown,
        opts: unknown
      ) => void;
    };
    CLINICAL_OS_PRINT_ROOT?: string;
  }
}

const cache: { html: Record<string, string>; locales: Record<string, unknown>; css: string | null } =
  {
    html: {},
    locales: {},
    css: null,
  };

function printRootHint() {
  if (window.CLINICAL_OS_PRINT_ROOT) return String(window.CLINICAL_OS_PRINT_ROOT);
  return "/print-kit";
}

function patientAppBase() {
  return String(
    window.CLINICAL_OS_PATIENT_URL ||
      import.meta.env.VITE_PATIENT_URL ||
      "http://127.0.0.1:5175"
  ).replace(/\/$/, "");
}

export function patientShareUrl(shareToken: string) {
  if (!shareToken) return "";
  return `${patientAppBase()}/?token=${encodeURIComponent(shareToken)}`;
}

async function loadAsset(relPath: string): Promise<string> {
  if (window.clinicalOSDesktop?.readPrintAsset) {
    return window.clinicalOSDesktop.readPrintAsset(relPath);
  }
  const base = printRootHint().replace(/\/$/, "");
  const url = `${base}/${relPath}`.replace(/\\/g, "/");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load print asset ${relPath}`);
  return res.text();
}

async function loadJson(relPath: string) {
  return JSON.parse(await loadAsset(relPath));
}

function normalizeLocale(locale?: string) {
  const v = String(locale || "en").toLowerCase();
  if (v === "bn" || v === "both") return v;
  return "en";
}

export function buildPayload(ctx: PadCtx) {
  const {
    patient,
    meds,
    diagnosis,
    advice,
    adviceBn,
    complaint,
    followUp,
    chamber,
    doctor,
    queueRow,
    rxMeta,
    paper,
    locale,
  } = ctx;

  const authoredOn = String(rxMeta?.authoredOn || new Date().toISOString());
  const verifyCode = String(rxMeta?.verifyCode || "");
  const shareToken = String(rxMeta?.shareToken || "");
  const shareUrl = patientShareUrl(shareToken);
  const verifyApi =
    verifyCode && window.CLINICAL_OS_API_URL
      ? `${String(window.CLINICAL_OS_API_URL).replace(/\/$/, "")}/prescriptions/verify/${verifyCode}`
      : "";
  const qrPayload = shareUrl || verifyApi || verifyCode;
  const paperSize = paper || String(chamber?.paperDefault || "a5");
  const accent = String(chamber?.padAccent || "#0b5f4b");

  return {
    meta: {
      templateId: "general",
      paper: paperSize === "a4" ? "a4" : "a5",
      locale: normalizeLocale(locale),
    },
    rx: {
      id: String(rxMeta?.id || `RX-${Date.now()}`),
      version: Number(rxMeta?.version || 1),
      status: "signed",
      authoredOn,
      followUpDate: followUp || "",
      diagnosis: diagnosis || "",
      chiefComplaint: complaint || "",
      advice: advice || "",
      adviceBn: adviceBn || "",
      qrPayload,
      verifyUrl: shareUrl || verifyApi,
      shareUrl,
      shareToken,
      verifyCode,
    },
    prescriber: {
      name: String(doctor?.name || "Doctor"),
      qualification: String(doctor?.qualification || ""),
      bmdc: String(doctor?.bmdc || doctor?.bmdcNumber || "—"),
      phone: String(doctor?.phone || ""),
      signatureDataUrl: loadDoctorSignature()?.dataUrl || "",
    },
    chamber: {
      name: String(chamber?.name || "Chamber"),
      address: String(chamber?.address || ""),
      phone: String(chamber?.phone || ""),
      hours: String(chamber?.hours || ""),
      logoUrl: String(chamber?.logoUrl || ""),
      padAccent: accent,
      paperDefault: paperSize === "a4" ? "a4" : "a5",
    },
    patient: {
      id: String(patient?.id || ""),
      name: String(patient?.name || ""),
      ageYears: patient?.ageYears,
      sex: String(patient?.sex || ""),
      weightKg: patient?.weightKg,
      heightCm: patient?.heightCm,
      phone: String(patient?.phone || ""),
      address: String(patient?.address || ""),
      allergies: Array.isArray(patient?.allergies)
        ? (patient!.allergies as string[]).join(", ")
        : String(patient?.allergies || ""),
    },
    visit: {
      serial: queueRow?.serial != null ? String(queueRow.serial) : "",
      fee: queueRow?.feeBdt ?? chamber?.fee ?? chamber?.feeBdt,
      vitals: queueRow?.vitals || {},
    },
    medications: (meds || []).map((m, i) => {
      const loc = freqLocaleFromPad(ctx.locale);
      return {
        lineNo: i + 1,
        genericName: String(m.generic || ""),
        brandName: String(m.brand || ""),
        strength: String(m.strength || ""),
        form: String(m.form || ""),
        route: "Oral",
        dose: String(m.dose || ""),
        frequency: formatFrequency(m.frequency, loc),
        duration: m.durationDays
          ? formatDurationDays(m.durationDays, loc)
          : String(m.duration || ""),
        quantity: "",
        instruction: String(m.instruction || ""),
        instructionBn: String(m.instructionBn || ""),
        prnMax: "",
        substitutionAllowed: true,
      };
    }),
  };
}

async function ensureRenderer() {
  if (window.PadRender) return;
  const src = await loadAsset("print/shared/render.js");
  const s = document.createElement("script");
  s.text = src;
  document.head.appendChild(s);
  if (!window.PadRender) throw new Error("PadRender failed to load");
}

async function ensureCss() {
  if (cache.css) return cache.css;
  cache.css = await loadAsset("print/shared/pad.css");
  return cache.css;
}

async function ensureTemplate(tpl: string) {
  if (!cache.html[tpl]) {
    cache.html[tpl] = await loadAsset(`print/shared/${tpl}.body.html`);
  }
  return cache.html[tpl];
}

async function ensureLocale(locale: string) {
  const key = locale === "bn" ? "bn" : "en";
  if (!cache.locales[key]) {
    cache.locales[key] = await loadJson(`locales/${key}.json`);
  }
  const loc = cache.locales[key] as { labels?: unknown };
  return loc.labels || loc;
}

function ensureHost() {
  let host = document.getElementById("pad-print-host");
  if (host) return host;
  host = document.createElement("div");
  host.id = "pad-print-host";
  host.setAttribute("aria-hidden", "true");
  host.style.cssText =
    "position:fixed;left:-10000px;top:0;width:148mm;background:#fff;z-index:-1;";
  host.dataset.paper = "a5";
  document.body.appendChild(host);

  if (!document.getElementById("pad-print-style")) {
    const style = document.createElement("style");
    style.id = "pad-print-style";
    style.textContent = `
      @media screen { #pad-print-host { visibility: hidden; } }
      @media print {
        body * { visibility: hidden !important; }
        #pad-print-host, #pad-print-host * { visibility: visible !important; }
        #pad-print-host {
          position: absolute !important; left: 0 !important; top: 0 !important;
          width: 100% !important; z-index: 9999 !important;
        }
        .app-header, .toast-host, .wb-overlay { display: none !important; }
      }
    `;
    document.head.appendChild(style);
  }
  return host;
}

export async function renderToHost(payload: ReturnType<typeof buildPayload>) {
  await ensureRenderer();
  const css = await ensureCss();
  if (!document.getElementById("pad-css-link")) {
    const tag = document.createElement("style");
    tag.id = "pad-css-link";
    tag.textContent = css;
    document.head.appendChild(tag);
  }

  const tpl = payload.meta?.templateId || "general";
  const locale = normalizeLocale(payload.meta?.locale || "en");
  const paper = payload.meta?.paper || "a5";
  const html = await ensureTemplate(tpl);
  const labelsEn = await ensureLocale("en");
  const labelsBn = locale === "both" || locale === "bn" ? await ensureLocale("bn") : null;
  const labels = locale === "bn" ? labelsBn : labelsEn;
  const host = ensureHost();
  host.dataset.paper = paper;
  host.style.width = paper === "a4" ? "210mm" : "148mm";
  window.PadRender!.mount(host, html, payload, labels, {
    paper,
    locale,
    labelsBn: locale === "both" ? labelsBn : undefined,
  });
  const sheet = host.querySelector(".sheet") as HTMLElement | null;
  if (sheet) {
    sheet.classList.remove("a4", "a5");
    sheet.classList.add(paper);
  }
  return host;
}

export async function printPad(ctx: PadCtx) {
  const payload = buildPayload(ctx);
  await renderToHost(payload);
  await new Promise((r) => setTimeout(r, 80));
  if (window.clinicalOSDesktop?.print) {
    await window.clinicalOSDesktop.print({ printBackground: true });
  } else {
    window.print();
  }
  return payload;
}
