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

  // Always refresh print CSS so older sessions pick up blank-page fixes.
  let style = document.getElementById("pad-print-style") as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = "pad-print-style";
    document.head.appendChild(style);
  }
  style.textContent = `
    @media screen {
      #pad-print-host { visibility: hidden; pointer-events: none; }
    }
    @media print {
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        background: #fff !important;
        height: auto !important;
        overflow: visible !important;
      }
      /* Hide app chrome — do NOT use visibility:hidden on body * (causes blank PDF pages). */
      body > *:not(#pad-print-host) { display: none !important; }
      #pad-print-host {
        display: block !important;
        position: static !important;
        left: auto !important;
        top: auto !important;
        width: auto !important;
        height: auto !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #fff !important;
        z-index: auto !important;
        visibility: visible !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      #pad-print-host .sheet {
        page-break-after: avoid !important;
        break-after: avoid-page !important;
        margin: 0 !important;
        box-shadow: none !important;
      }
    }
  `;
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

async function waitForPrintAssets(host: HTMLElement, ms = 1200) {
  const imgs = [...host.querySelectorAll("img")].filter((img) => {
    const el = img as HTMLImageElement;
    return !!el.src && !el.complete;
  }) as HTMLImageElement[];
  if (!imgs.length) {
    await new Promise((r) => setTimeout(r, 120));
    return;
  }
  await Promise.race([
    Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
          })
      )
    ),
    new Promise((r) => setTimeout(r, ms)),
  ]);
}

export async function printPad(ctx: PadCtx) {
  window.dispatchEvent(new Event("cos:stop-dictation"));
  const payload = buildPayload(ctx);
  const host = await renderToHost(payload);
  // Ensure A5/A4 page box matches the sheet (QR + footer stay on one page).
  const paper = payload.meta?.paper === "a4" ? "A4" : "A5";
  let pageStyle = document.getElementById("pad-page-style") as HTMLStyleElement | null;
  if (!pageStyle) {
    pageStyle = document.createElement("style");
    pageStyle.id = "pad-page-style";
    document.head.appendChild(pageStyle);
  }
  pageStyle.textContent = `@page { size: ${paper} portrait; margin: 8mm; }`;
  await waitForPrintAssets(host);
  if (window.clinicalOSDesktop?.print) {
    await window.clinicalOSDesktop.print({ printBackground: true });
  } else {
    window.print();
  }
  return payload;
}
