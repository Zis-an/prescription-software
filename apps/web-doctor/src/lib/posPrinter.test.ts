import { strict as assert } from "node:assert";
import { test } from "node:test";
import { connectPrinter, dither, getPrinter, slipHtml, slipText, toEscPos, wrapText } from "../../../shared/pos-printer.mjs";
import { loadDesign, receiptLines, storedReceiptLines, type Visit } from "../../../shared/receipt.mjs";

const picture = (w: number, h: number, black: [number, number][]) => {
  const px = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x, y] of black) px.set([0, 0, 0, 255], (y * w + x) * 4);
  return px;
};

test("a picture becomes ESC/POS raster, without the blank paper around it", () => {
  const out = toEscPos(picture(16, 5, [[0, 1], [15, 2]]), 16, 5);
  assert.deepEqual([...out], [
    0x1b, 0x40, // reset
    0x1d, 0x76, 0x30, 0, 2, 0, 2, 0, // 2 bytes by 2 rows
    0x80, 0x00, 0x00, 0x01,
    0x1b, 0x64, 4, 0x1d, 0x56, 0x42, 0, // feed and cut
  ]);
});

test("a long slip goes out in bands the printer can hold", () => {
  const out = [...toEscPos(picture(8, 300, [[0, 0], [0, 299]]), 8, 300)];
  const heads = out.flatMap((b, i) => (b === 0x1d && out[i + 1] === 0x76 ? [out[i + 6]] : []));
  assert.deepEqual(heads, [128, 128, 44]);
  assert.equal(out.length, 2 + 3 * 8 + 300 + 7);
});

test("long names wrap, and a word wider than the paper is cut", () => {
  const measure = (t: string) => t.length;
  assert.deepEqual(wrapText("Green Life Chamber", 10, measure), ["Green Life", "Chamber"]);
  assert.deepEqual(wrapText("abcdefghijkl", 5, measure), ["abcde", "fghij", "kl"]);
  assert.deepEqual(wrapText("", 5, measure), []);
});

const visit: Visit = {
  chamber: { name: "Green <Life>", address: "Dhaka" },
  doctor: { fullName: "Dr. A" },
  patient: { name: "Rahima", ageYears: 0, sex: "F" },
  serial: 7,
  visitDate: "2026-12-30",
  feeBdt: 1000,
  discountBdt: 200,
};
const text = (v: Visit) => receiptLines(v).map((l) => l.text ?? (l.rule ? "--" : `${l.left}: ${l.right}`));
const paid = { invoiceNo: "VF-1", status: "ISSUED", feeBdt: 800, tenderedBdt: 1000, changeBdt: 200, paidAt: "2026-12-30T10:00:00Z", collectedBy: { fullName: "Mitu" } };

test("an unpaid visit never prints as a receipt", () => {
  const t = text(visit);
  assert.ok(t.includes("VISIT FEE SLIP") && t.includes("NOT PAID") && t.includes("This is not a receipt."));
  assert.ok(t.includes("Discount: -200 Tk") && t.includes("To pay: 800 Tk") && t.includes("Age / sex: 0 y / F"));
  assert.ok(!t.some((x) => /^PAID|MONEY RECEIPT|Received by/.test(x)));
});

test("a paid visit prints what was taken; a void one says so", () => {
  const t = text({ ...visit, receipt: paid });
  for (const line of ["MONEY RECEIPT", "PAID", "Serial 7", "Receipt no: VF-1", "Visit: 30/12/2026", "Paid: 800 Tk", "Change: 200 Tk", "Received by: Mitu"]) assert.ok(t.includes(line), line);
  // Another amount was taken than booked: the discount would not add up.
  assert.ok(!text({ ...visit, receipt: { ...paid, feeBdt: 500 } }).some((x) => x.startsWith("Discount")));
  const v = text({ ...visit, receipt: { ...paid, status: "VOID", voidReason: "Wrong fee" } });
  assert.ok(v.includes("VOID: Wrong fee") && v.includes("This is not a receipt.") && !v.includes("Paid: 800 Tk"));
});

test("a design changes the look, never what makes it a receipt", () => {
  const logo = "data:image/png;base64,iVBORw0KGgo=";
  const v = { ...visit, receipt: paid };
  const design = { logo, title: "Cash memo", header: "Heart specialist\nFri closed", footer: "আবার আসবেন", hide: ["chamberName", "address", "serial", "age", "phone", "doctor", "bmdc", "cash", "collectedBy", "time"] } as const;
  const lines = receiptLines(v, { ...design, hide: [...design.hide] });
  assert.equal(lines[0].image, logo);
  assert.equal(slipText(lines), "Heart specialist. Fri closed. Cash memo. PAID. Receipt no: VF-1. Visit: 30/12/2026. Patient: Rahima. Visit fee: 1,000 Tk. Discount: -200 Tk. Paid: 800 Tk. আবার আসবেন");
  // The name stays without a logo in its place, and an unpaid slip keeps its warning.
  const plain = slipText(receiptLines(visit, { title: "Cash memo", footer: "Bye", hide: ["chamberName"] }));
  assert.ok(plain.startsWith("Green <Life>") && plain.includes("VISIT FEE SLIP") && plain.endsWith("This is not a receipt.") && !plain.includes("Bye"));
  assert.deepEqual(receiptLines(v, {}), receiptLines(v));
});

test("only a picture held in the slip is printed", () => {
  assert.ok(slipHtml([{ image: "data:image/png;base64,iVBORw0KGgo=", width: 0.5 }], "80").includes("max-width:50%"));
  for (const image of ["https://x.test/a.png", 'data:image/png;base64,AA" onerror="x']) assert.ok(!slipHtml([{ image, width: 0.5 }], "80").includes("<img"));
});

test("greys become as many black dots as they are dark", () => {
  const px = new Uint8ClampedArray(20 * 20 * 4).fill(64);
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  dither(px, 20, 20);
  const black = px.filter((v, i) => i % 4 === 0 && v === 0).length;
  assert.ok(black > 280 && black < 320, String(black));
});

test("without an answer the design used last prints", async () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const kept = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } });
  const down = () => Promise.reject(new Error("offline"));
  try {
    assert.deepEqual(await loadDesign(down, "c", "d"), {});
    assert.deepEqual(await loadDesign(async () => ({ title: "Memo" }), "c", "d"), { title: "Memo" });
    assert.deepEqual(await loadDesign(down, "c", "d"), { title: "Memo" });
    assert.deepEqual(await loadDesign(down, "other", "d"), {});
  } finally {
    if (was) Object.defineProperty(globalThis, "localStorage", was);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test("the printed page escapes names and fits its paper", () => {
  const html = slipHtml(storedReceiptLines({ ...visit, ...paid, serial: 7 }), "58");
  assert.ok(html.includes("Green &lt;Life&gt;") && html.includes("width:48mm"));
});

test("without a saved choice the computer's printer is used", () => {
  assert.deepEqual(getPrinter(), { paper: "80", method: "system", slow: false });
});

test("after choosing a device that cannot print, the next try asks again", async () => {
  const device = (id: string, prints: boolean) => {
    const gatt = {
      connected: false,
      connect: async () => ((gatt.connected = true), gatt),
      disconnect: () => void (gatt.connected = false),
      getPrimaryServices: async () => [{ getCharacteristics: async () => [{ properties: { write: prints } }] }],
    };
    return { id, name: id, gatt, addEventListener: () => undefined };
  };
  const picks = [device("Headphones", false), device("POS-58", true)];
  const was = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { bluetooth: { requestDevice: async () => picks.shift() } } });
  try {
    await assert.rejects(connectPrinter(), /cannot be printed/);
    assert.equal(await connectPrinter(), "POS-58");
  } finally {
    if (was) Object.defineProperty(globalThis, "navigator", was);
  }
});

test("a missing adapter and a device without printer services are named plainly", async () => {
  const gatt = {
    connected: false,
    connect: async () => ((gatt.connected = true), gatt),
    disconnect: () => void (gatt.connected = false),
    getPrimaryServices: async () => {
      throw Object.assign(new Error("No Services matching UUID found in Device."), { name: "NotFoundError" });
    },
  };
  let off = true;
  const requestDevice = async () => {
    if (off) throw Object.assign(new Error("Bluetooth adapter not available."), { name: "NotFoundError" });
    return { id: "Watch", name: "Watch", gatt, addEventListener: () => undefined };
  };
  const was = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { bluetooth: { requestDevice } } });
  try {
    await assert.rejects(connectPrinter({ choose: true }), /Bluetooth is off or missing/);
    off = false;
    await assert.rejects(connectPrinter({ choose: true }), /cannot be printed/);
  } finally {
    if (was) Object.defineProperty(globalThis, "navigator", was);
  }
});
