/**
 * Money receipts on POS printers (58 or 80 mm thermal paper) or normal paper.
 *
 * A slip is a list of lines (receipt.mjs). It prints in one of three ways:
 *  - system: the computer's print dialog, for any printer installed there;
 *  - bluetooth: straight to a Bluetooth (BLE) receipt printer, from Chrome, Edge or the desktop app;
 *  - rawbt: through the RawBT app on Android, for classic Bluetooth and USB printers.
 * The last two send the slip as a picture (ESC/POS raster), so Bangla prints on any printer.
 */

/** Dots across the print area at 203 dpi: 48 mm on 58 mm paper, 72 mm on 80 mm. */
const DOTS = { 58: 384, 80: 576 };
const FONT = '"Noto Sans", "Noto Sans Bengali", "Nirmala UI", Vrinda, sans-serif';

// Settings: per device, since each desk has its own printer.

const KEY = "cos.posPrinter";
const DEFAULTS = { paper: "80", method: "system", slow: false };

export const isAndroid = () => /android/i.test(globalThis.navigator?.userAgent ?? "");
export const canBluetooth = () => !!globalThis.navigator?.bluetooth;

export function getPrinter() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {
    /* private mode or a broken value */
  }
  const paper = ["58", "80", "a4"].includes(saved.paper) ? saved.paper : DEFAULTS.paper;
  // Direct printing is for receipt paper only.
  const method = paper !== "a4" && ["bluetooth", "rawbt"].includes(saved.method) ? saved.method : "system";
  return { paper, method, slow: saved.slow === true };
}

export function setPrinter(change) {
  const next = { ...getPrinter(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* used now, not remembered */
  }
  return getPrinter();
}

// Slip → picture

/** Breaks text into lines no wider than `max`; a single longer word is cut. */
export function wrapText(text, max, measure) {
  const out = [];
  let line = "";
  for (let word of String(text).split(/\s+/).filter(Boolean)) {
    if (line && measure(`${line} ${word}`) <= max) {
      line += ` ${word}`;
      continue;
    }
    if (line) out.push(line);
    while (measure(word) > max && [...word].length > 1) {
      const chars = [...word];
      let n = chars.length - 1;
      while (n > 1 && measure(chars.slice(0, n).join("")) > max) n--;
      out.push(chars.slice(0, n).join(""));
      word = chars.slice(n).join("");
    }
    line = word;
  }
  if (line) out.push(line);
  return out;
}

/** Greys as dots of black and white (Floyd-Steinberg), in place, for printers that know no grey. */
export function dither(px, width, height) {
  const grey = new Float32Array(width * height);
  for (let i = 0; i < grey.length; i++) {
    const a = px[i * 4 + 3] / 255;
    grey[i] = (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) * a + 255 * (1 - a);
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const v = grey[i] < 128 ? 0 : 255;
      const off = grey[i] - v;
      px.set([v, v, v, 255], i * 4);
      if (x + 1 < width) grey[i + 1] += (off * 7) / 16;
      if (y + 1 < height) {
        if (x > 0) grey[i + width - 1] += (off * 3) / 16;
        grey[i + width] += (off * 5) / 16;
        if (x + 1 < width) grey[i + width + 1] += off / 16;
      }
    }
  }
}

/** A slip as words, for screen readers. */
export const slipText = (lines) =>
  lines.map((l) => l.text ?? (l.left != null ? `${l.left}: ${l.right}` : "")).filter(Boolean).join(". ");

/** Only pictures held in the slip itself: nothing is fetched while printing. */
const isPicture = (src) => /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(src);

async function loadPicture(src) {
  if (!isPicture(src)) return null;
  const img = new Image();
  img.src = src;
  // A broken logo must not stop a receipt.
  return img.decode().then(() => img, () => null);
}

/** The slip drawn black on white at the printer's own dots. Also the preview: what shows is what prints. */
export async function drawSlip(lines, paper) {
  const width = DOTS[paper] ?? DOTS[80];
  const base = width === DOTS[58] ? 20 : 23;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const font = (l) => `${l.bold ? 700 : 400} ${Math.round(base * (l.size ?? 1))}px ${FONT}`;
  const words = lines.map((l) => [l.text, l.left, l.right].filter(Boolean).join(" ")).join(" ");
  await Promise.all([400, 700].map((w) => document.fonts?.load(`${w} ${base}px ${FONT}`, words).catch(() => undefined)));

  const pictures = new Map();
  for (const l of lines) if (l.image) pictures.set(l, await loadPicture(l.image));

  /** First measures, then draws at the final height. */
  const lay = (draw) => {
    let y = 4;
    for (const l of lines) {
      if (l.rule) {
        if (draw) for (let x = 0; x < width; x += 10) ctx.fillRect(x, y + 7, 6, 2);
        y += 16;
        continue;
      }
      if (l.image) {
        const img = pictures.get(l);
        if (!img) continue;
        // No taller than half the paper's width: a logo, not a page.
        const k = Math.min((width * l.width) / img.naturalWidth, (width * 0.5) / img.naturalHeight);
        const w = Math.max(1, Math.round(img.naturalWidth * k));
        const h = Math.max(1, Math.round(img.naturalHeight * k));
        if (draw) {
          const x = Math.round((width - w) / 2);
          ctx.drawImage(img, x, y, w, h);
          const part = ctx.getImageData(x, y, w, h);
          dither(part.data, w, h);
          ctx.putImageData(part, x, y);
        }
        y += h + 6;
        continue;
      }
      ctx.font = font(l);
      const step = Math.round(base * (l.size ?? 1) * 1.38);
      const measure = (t) => ctx.measureText(t).width;
      const put = (text, align) => {
        if (!draw) return;
        ctx.textAlign = align;
        ctx.fillText(text, align === "center" ? width / 2 : align === "right" ? width : 0, y + step * 0.78);
      };
      if (l.text != null) {
        const pad = l.box ? 6 : 0;
        const top = y;
        y += pad;
        for (const t of wrapText(l.text, width - (l.box ? 24 : 0), measure)) {
          put(t, l.align ?? "center");
          y += step;
        }
        y += pad;
        if (l.box) {
          if (draw) {
            ctx.lineWidth = 2;
            ctx.strokeRect(1, top + 1, width - 2, y - top - 2);
          }
          y += 6;
        }
        continue;
      }
      // Label left, value right; a long value goes on under it.
      const room = width - Math.min(measure(l.left) + 12, width * 0.5);
      const values = wrapText(l.right, room, measure);
      put(l.left, "left");
      for (const v of values.length ? values : [""]) {
        put(v, "right");
        y += step;
      }
    }
    return y + 4;
  };

  const height = Math.ceil(lay(false));
  canvas.width = width;
  canvas.height = height;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#000";
  ctx.strokeStyle = "#000";
  lay(true);
  return canvas;
}

/** Rows sent at once: small bands keep a cheap printer's memory from overflowing. */
const BAND = 128;

/** RGBA pixels as ESC/POS: reset, the picture in bands, feed past the tear bar, cut. Blank rows around it are left out. */
export function toEscPos(px, width, height) {
  const rowBytes = Math.ceil(width / 8);
  const bits = new Uint8Array(rowBytes * height);
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (px[i + 3] < 128 || 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] >= 160) continue;
      bits[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
      if (y < top) top = y;
      bottom = y;
    }
  }
  const parts = [[0x1b, 0x40]];
  for (let y = top; y <= bottom; y += BAND) {
    const rows = Math.min(BAND, bottom - y + 1);
    // GS v 0: raster picture
    parts.push([0x1d, 0x76, 0x30, 0, rowBytes & 0xff, rowBytes >> 8, rows & 0xff, rows >> 8], bits.subarray(y * rowBytes, (y + rows) * rowBytes));
  }
  parts.push([0x1b, 0x64, 4, 0x1d, 0x56, 0x42, 0]);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// Bluetooth

/** Services of common receipt printers; the browser only opens those named up front. */
const SERVICES = ["18f0", "ff00", "ffe0", "fee7", "ae30", "ae00", "ffb0"]
  .map((s) => `0000${s}-0000-1000-8000-00805f9b34fb`)
  .concat("e7810a71-73ae-499d-8c15-faa9aef0c3f2", "49535343-fe7d-4ae5-8fa9-9fafd205e455");
const LAST = "cos.posPrinter.last";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Kept while the app is open, so each receipt does not connect again.
let device = null;
let channel = null;
let opening = null;
/** Why `readyPrinter` found no printer, for the print that follows. */
let missed = null;
let sending = Promise.resolve();
const listeners = new Set();
const tell = () => listeners.forEach((l) => l());

export function onPrinterChange(l) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The name of the connected printer, or null. */
export const connectedPrinter = () => (device?.gatt?.connected && channel ? device.name || "Printer" : null);

function use(d) {
  if (device && device !== d) device.gatt.disconnect();
  if (device !== d) {
    channel = null;
    d.addEventListener("gattserverdisconnected", () => {
      if (d !== device) return;
      channel = null;
      tell();
    });
  }
  device = d;
}

/** Remembers the printer that worked; null forgets it, so the next try asks which one. */
function remember(id) {
  try {
    if (id) localStorage.setItem(LAST, id);
    else localStorage.removeItem(LAST);
  } catch {
    /* asked for again next time */
  }
}

/** Where data goes on ISSC printers, which list a writable settings channel before it. */
const DATA_CHANNELS = ["49535343-8841-43f4-a8d4-ecbe34729bb3"];

async function findChannel(server) {
  const services = await server.getPrimaryServices().catch((e) => {
    // The browser's answer when the device has none of the services above.
    if (e?.name === "NotFoundError") return [];
    throw e;
  });
  for (const service of services) {
    // Some services refuse to be listed: try the next.
    const all = await service.getCharacteristics().catch(() => []);
    const writable = all.filter((x) => x.properties.write || x.properties.writeWithoutResponse);
    const c = writable.find((x) => DATA_CHANNELS.includes(x.uuid)) ?? writable[0];
    if (c) return c;
  }
  throw Object.assign(new Error("This device cannot be printed to over Bluetooth. Choose another, or use the computer's printer."), { final: true, noService: !services.length });
}

/** The device did not work: the next try offers the list again. */
function forget() {
  remember(null);
  disconnectPrinter();
}

/** Windows often accepts a connection and drops it a moment later, so it is tried a few times. */
function open() {
  opening ??= (async () => {
    for (let n = 0; n < 3; n++) {
      try {
        const server = await device.gatt.connect();
        await sleep(300 + n * 400);
        if (!device.gatt.connected) throw new Error("dropped");
        channel = await findChannel(server);
        remember(device.id);
        tell();
        return;
      } catch (e) {
        channel = null;
        // A printer just connected may not have listed its services yet.
        if (e.final && (!e.noService || n === 2)) {
          forget();
          throw e;
        }
        await sleep(400);
      }
    }
    forget();
    throw new Error("Could not connect to the printer. Check that it is on and near, turn it off and on, then try again. If it is paired in the computer's Bluetooth settings, remove it there.");
  })().finally(() => (opening = null));
  return opening;
}

/**
 * Connects to the printer used last, or asks which one. Call it straight from
 * a click: the browser shows its device list only then. `choose` always asks.
 */
export async function connectPrinter({ choose = false } = {}) {
  missed = null;
  if (!canBluetooth()) throw new Error("Bluetooth printing needs Chrome or Edge, or the desktop app. Use the computer's printer instead.");
  if (!choose && connectedPrinter()) return connectedPrinter();
  const { bluetooth } = navigator;
  if (!choose && !device && bluetooth.getDevices) {
    const last = localStorage.getItem(LAST);
    const known = last && (await bluetooth.getDevices().catch(() => [])).find((d) => d.id === last);
    if (known) use(known);
  }
  if (choose || !device) {
    try {
      use(await bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES }));
    } catch (e) {
      if (e?.name === "NotFoundError") {
        throw new Error(/adapter not available/i.test(e.message) ? "Bluetooth is off or missing on this computer. Turn it on, or use the computer's printer." : "No printer was chosen.");
      }
      // The browser asks only right after a click.
      if (e?.name === "SecurityError") throw new Error("Connect the printer, then print again.");
      throw e;
    }
  }
  await open();
  return connectedPrinter();
}

/**
 * Connects the Bluetooth printer when this device prints to one. Called at the
 * click, before slower work such as saving a payment. A failure shows on printing,
 * which does not ask a second time.
 */
export async function readyPrinter() {
  missed = null;
  if (getPrinter().method !== "bluetooth") return;
  try {
    await connectPrinter();
  } catch (error) {
    missed = { error, until: Date.now() + 60_000 };
  }
}

export function disconnectPrinter() {
  device?.gatt?.disconnect();
  device = null;
  channel = null;
  tell();
}

async function sendBluetooth(bytes, slow) {
  const failed = missed;
  missed = null;
  if (failed && failed.until > Date.now() && !connectedPrinter()) throw failed.error;
  if (!connectedPrinter()) await connectPrinter();
  const c = channel;
  const answered = c.properties.write && !!c.writeValueWithResponse;
  // Without an answer from the printer, large or quick packets get lost.
  const size = slow ? 20 : answered ? 180 : 100;
  try {
    for (let i = 0; i < bytes.length; i += size) {
      const part = bytes.slice(i, i + size);
      if (answered) await c.writeValueWithResponse(part);
      else {
        await (c.writeValueWithoutResponse ? c.writeValueWithoutResponse(part) : c.writeValue(part));
        await sleep(slow ? 15 : 10);
      }
    }
  } catch {
    throw new Error("The printer stopped taking data. Check that it is on and near, then print again. If this keeps happening, turn on \"Print slowly\".");
  }
}

function sendRawBt(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  window.location.href = `rawbt:base64,${btoa(s)}`;
}

// The computer's print dialog

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The slip as a page: as wide as the receipt paper, or a column on normal paper. */
export function slipHtml(lines, paper, title = "Receipt") {
  const roll = paper !== "a4";
  const body = lines
    .map((l) => {
      if (l.rule) return "<hr>";
      if (l.image) return isPicture(l.image) ? `<p><img alt="" src="${l.image}" style="max-width:${Math.round(l.width * 100)}%"></p>` : "";
      const style = ` style="${l.bold ? "font-weight:700;" : ""}${l.size ? `font-size:${l.size}em;` : ""}${l.align ? `text-align:${esc(l.align)};` : ""}"`;
      return l.text != null ? `<p class="${l.box ? "box" : ""}"${style}>${esc(l.text)}</p>` : `<div${style}><span>${esc(l.left)}</span><span>${esc(l.right)}</span></div>`;
    })
    .join("");
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(title)}</title><style>
*{box-sizing:border-box}
@page{margin:${roll ? "0" : "15mm"}}
body{width:${paper === "58" ? "48mm" : paper === "80" ? "72mm" : "110mm"};margin:${roll ? "2mm auto" : "0"};color:#000;background:#fff;font:${paper === "58" ? "9pt" : "10pt"}/1.35 ${FONT.replace(/"/g, "'")}}
img{max-height:${paper === "58" ? "24mm" : "36mm"};vertical-align:top;margin-bottom:1mm}
p{margin:0;text-align:center;overflow-wrap:anywhere}
.box{margin:1mm 0;padding:1mm;border:1px solid #000}
div{display:flex;justify-content:space-between;gap:3mm}
div span:last-child{text-align:right;overflow-wrap:anywhere}
hr{margin:1.5mm 0;border:0;border-top:1px dashed #000}
</style></head><body>${body}</body></html>`;
}

async function printPage(html, paper) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:420px;height:640px;border:0;opacity:0;pointer-events:none";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(html);
  doc.close();
  await doc.fonts?.ready;
  await Promise.all([...doc.images].map((i) => i.decode().catch(() => undefined)));
  await sleep(100);
  if (paper !== "a4") {
    // One page exactly as long as the slip, so the roll stops there.
    const mm = Math.ceil((doc.body.scrollHeight * 25.4) / 96) + 6;
    doc.head.insertAdjacentHTML("beforeend", `<style>@page{size:${paper}mm ${mm}mm}</style>`);
  }
  frame.contentWindow.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 500));
  // Where the event does not come.
  setTimeout(() => frame.remove(), 120_000);
  frame.contentWindow.focus();
  frame.contentWindow.print();
}

/** Prints a whole page of its own (stickers) with the print dialog; the page sets its paper size itself. */
export const printHtml = (html) => printPage(html, "a4");

/** Prints a slip the way this device is set up to. */
export async function printSlip(lines, title) {
  const { paper, method, slow } = getPrinter();
  if (method === "system") return printPage(slipHtml(lines, paper, title), paper);
  const canvas = await drawSlip(lines, paper);
  const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  const bytes = toEscPos(data, canvas.width, canvas.height);
  if (method === "rawbt") return sendRawBt(bytes);
  // One slip after another, never mixed.
  const turn = sending.catch(() => undefined).then(() => sendBluetooth(bytes, slow));
  sending = turn;
  return turn;
}
