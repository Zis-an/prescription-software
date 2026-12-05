/**
 * Clinical OS — PadRender print bridge
 * Builds a schema-shaped prescription payload and prints via templates/print.
 */
(function (global) {
  const cache = { html: {}, locales: {}, css: null };

  function printRootHint() {
    if (global.CLINICAL_OS_PRINT_ROOT) return String(global.CLINICAL_OS_PRINT_ROOT);
    // From clinical-os-doctor → repo templates/ (dev file:// or static server)
    return "../../../templates";
  }

  async function loadAsset(relPath) {
    if (global.clinicalOSDesktop?.readPrintAsset) {
      return clinicalOSDesktop.readPrintAsset(relPath);
    }
    const base = printRootHint().replace(/\/$/, "");
    const url = `${base}/${relPath}`.replace(/\\/g, "/");
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load print asset ${relPath}`);
    return res.text();
  }

  async function loadJson(relPath) {
    const text = await loadAsset(relPath);
    return JSON.parse(text);
  }

  function buildPayload(ctx) {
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

    const authoredOn = rxMeta?.authoredOn || new Date().toISOString();
    const verifyCode = rxMeta?.verifyCode || "";
    const shareToken = rxMeta?.shareToken || "";
    const verifyUrl = shareToken
      ? `http://localhost:3001/prescriptions/share/${shareToken}`
      : verifyCode
        ? `http://localhost:3001/prescriptions/verify/${verifyCode}`
        : "";

    return {
      meta: {
        templateId: "general",
        paper: paper || "a5",
        locale: locale === "bn" ? "bn" : "en",
      },
      rx: {
        id: rxMeta?.id || `RX-${Date.now()}`,
        version: rxMeta?.version || 1,
        status: "signed",
        authoredOn,
        followUpDate: followUp || "",
        diagnosis: diagnosis || "",
        chiefComplaint: complaint || "",
        advice: advice || "",
        adviceBn: adviceBn || "",
        qrPayload: verifyUrl || verifyCode,
        verifyUrl,
      },
      prescriber: {
        name: doctor?.name || "Doctor",
        qualification: doctor?.qualification || "",
        bmdc: doctor?.bmdc || doctor?.bmdcNumber || "—",
        phone: doctor?.phone || "",
        signatureDataUrl: "",
      },
      chamber: {
        name: chamber?.name || "Chamber",
        address: chamber?.address || "",
        phone: chamber?.phone || "",
        hours: chamber?.hours || "",
        logoUrl: "",
        padAccent: "#0b5f4b",
      },
      patient: {
        id: patient?.id || "",
        name: patient?.name || "",
        ageYears: patient?.ageYears,
        sex: patient?.sex || "",
        weightKg: patient?.weightKg,
        heightCm: patient?.heightCm,
        phone: patient?.phone || "",
        address: patient?.address || "",
        allergies: Array.isArray(patient?.allergies)
          ? patient.allergies.join(", ")
          : patient?.allergies || "",
      },
      visit: {
        serial: queueRow?.serial != null ? String(queueRow.serial) : "",
        fee: queueRow?.feeBdt ?? chamber?.fee ?? chamber?.feeBdt,
        vitals: queueRow?.vitals || {},
      },
      medications: (meds || []).map((m, i) => ({
        lineNo: i + 1,
        genericName: m.generic || "",
        brandName: m.brand || "",
        strength: m.strength || "",
        form: m.form || "",
        route: "Oral",
        dose: m.dose || "",
        frequency: m.frequency || "",
        duration: m.durationDays ? `${m.durationDays} days` : m.duration || "",
        quantity: "",
        instruction: m.instruction || "",
        instructionBn: m.instructionBn || "",
        prnMax: "",
        substitutionAllowed: true,
      })),
    };
  }

  async function ensureRenderer() {
    if (global.PadRender) return;
    const src = await loadAsset("print/shared/render.js");
    const s = document.createElement("script");
    s.text = src;
    document.head.appendChild(s);
    if (!global.PadRender) throw new Error("PadRender failed to load");
  }

  async function ensureCss() {
    if (cache.css) return cache.css;
    cache.css = await loadAsset("print/shared/pad.css");
    return cache.css;
  }

  async function ensureTemplate(tpl) {
    if (!cache.html[tpl]) {
      cache.html[tpl] = await loadAsset(`print/shared/${tpl}.body.html`);
    }
    return cache.html[tpl];
  }

  async function ensureLocale(locale) {
    const key = locale === "bn" ? "bn" : "en";
    if (!cache.locales[key]) {
      cache.locales[key] = await loadJson(`locales/${key}.json`);
    }
    return cache.locales[key].labels || cache.locales[key];
  }

  function ensureHost() {
    let host = document.getElementById("pad-print-host");
    if (host) return host;
    host = document.createElement("div");
    host.id = "pad-print-host";
    host.setAttribute("aria-hidden", "true");
    host.style.cssText =
      "position:fixed;left:-10000px;top:0;width:148mm;background:#fff;z-index:-1;";
    document.body.appendChild(host);

    if (!document.getElementById("pad-print-style")) {
      const style = document.createElement("style");
      style.id = "pad-print-style";
      style.textContent = `
        @media screen {
          #pad-print-host { visibility: hidden; }
        }
        @media print {
          body * { visibility: hidden !important; }
          #pad-print-host, #pad-print-host * { visibility: visible !important; }
          #pad-print-host {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            z-index: 9999 !important;
          }
          .app-header, .subhead, .toast, #toast-root { display: none !important; }
        }
      `;
      document.head.appendChild(style);
    }
    return host;
  }

  async function renderToHost(payload) {
    await ensureRenderer();
    const css = await ensureCss();
    if (!document.getElementById("pad-css-link")) {
      const tag = document.createElement("style");
      tag.id = "pad-css-link";
      tag.textContent = css;
      document.head.appendChild(tag);
    }

    const tpl = payload.meta?.templateId || "general";
    const locale = payload.meta?.locale || "en";
    const paper = payload.meta?.paper || "a5";
    const html = await ensureTemplate(tpl);
    const labels = await ensureLocale(locale);
    const host = ensureHost();
    PadRender.mount(host, html, payload, labels, { paper, locale });
    const sheet = host.querySelector(".sheet");
    if (sheet) {
      sheet.classList.remove("a4", "a5");
      sheet.classList.add(paper);
      sheet.style.size = paper === "a4" ? "A4" : "A5";
    }
    return host;
  }

  async function print(ctx) {
    const payload = buildPayload(ctx);
    await renderToHost(payload);
    await new Promise((r) => setTimeout(r, 80));
    if (global.clinicalOSDesktop?.print) {
      await clinicalOSDesktop.print({ printBackground: true });
    } else {
      global.print();
    }
    return payload;
  }

  global.ClinicalOSPadPrint = {
    buildPayload,
    renderToHost,
    print,
    loadAsset,
  };
})(window);
