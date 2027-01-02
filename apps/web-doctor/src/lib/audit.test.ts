import assert from "node:assert/strict";
import { test } from "node:test";

const box = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, String(v)), removeItem: (k: string) => void box.delete(k) };
g.window = { CLINICAL_OS_API_URL: "http://api", dispatchEvent: () => true, addEventListener: () => {} };
let server: (url: string, init: RequestInit) => unknown = () => ({});
g.fetch = async (url: string, init: RequestInit) => new Response(JSON.stringify(server(url, init)));

const api = await import("../api/client.ts");
const sig = await import("./doctorSignature.ts");
const { changeLine } = await import("../patients/longterm/api.ts");
const { clinicDayOfStamp } = await import("../appointments/days.ts");
const { clockSkew, livePause } = await import("../queue/rules.ts");
const { cardHtml, nextOutside } = await import("../patients/vaccines/schedule.ts");

const signIn = (id: string, name = id) => {
  box.set("cos.doctor.token", "t");
  box.set("cos.doctor.session", JSON.stringify({ doctor: { id, name }, chambers: [] }));
};

test("a timestamp before 6 am in the clinic is that clinic day", () => {
  assert.equal(api.mapPatient({ id: "p", updatedAt: "2027-01-01T20:00:00.000Z" })!.lastVisit, "2027-01-02");
  assert.equal(clinicDayOfStamp("2027-01-01T20:00:00.000Z"), "2027-01-02");
  assert.equal(clinicDayOfStamp("2027-01-02T01:00:00+06:00"), "2027-01-02");
  assert.equal(clinicDayOfStamp("2027-01-02"), "2027-01-02");
});

test("signing out while the session refreshes stays signed out", async () => {
  signIn("d1");
  server = (url) => {
    if (url.endsWith("/auth/me")) {
      box.delete("cos.doctor.token");
      box.delete("cos.doctor.session");
    }
    return { id: "d1", role: "DOCTOR", chambers: [] };
  };
  assert.equal(await api.refreshSession(), null);
  assert.equal(api.getSession(), null);
});

test("changing a long-term line sends no id", async () => {
  signIn("d1");
  let sent: Record<string, unknown> = {};
  server = (_, init) => ((sent = JSON.parse(String(init.body))), []);
  const line = { id: "l1", day: "2027-01-01", stopped: false, dose: "5 mg", effect: "", sideEffects: "", note: "", testsDone: [] };
  await changeLine("l1", line);
  assert.ok(!("id" in sent));
  assert.equal(sent.dose, "5 mg");
});

test("each doctor has their own signature", () => {
  const img = "data:image/png;base64,AA";
  box.set("cos.doctor.signature.v1", JSON.stringify({ dataUrl: img, updatedAt: "", name: "Dr. One" }));
  signIn("d2", "Dr. Two");
  assert.equal(sig.loadDoctorSignature(), null);
  signIn("d1", "Dr. One");
  assert.equal(sig.loadDoctorSignature()?.dataUrl, img);
  sig.saveDoctorSignature(img, "Dr. One");
  signIn("d2", "Dr. Two");
  assert.equal(sig.loadDoctorSignature(), null);
});

test("a pause holds by the server's clock", () => {
  const server = Date.parse("2027-01-02T10:00:00Z");
  const device = server + 3_600_000;
  const board = { pause: { until: "2027-01-02T10:10:00Z" }, skew: clockSkew("2027-01-02T10:00:00Z", device) };
  assert.ok(livePause(board, device));
  assert.equal(livePause(board, device + 11 * 60_000), null);
  assert.equal(clockSkew(undefined), 0);
});

test("a next date set on the last dose of a course is kept", () => {
  const p = { sex: "male", ageYears: 40 };
  const dose = (n: number) => ({ id: `h${n}`, code: "hepb", name: "Hepatitis B", dose: n, givenOn: `2026-0${n}-01`, nextOn: "2027-03-01", brand: null, batchNo: null, place: null, note: null, doctor: { id: "d", fullName: "A" } });
  assert.equal(nextOutside(p, [dose(1)], "2027-01-02").length, 0);
  assert.equal(nextOutside(p, [dose(3)], "2027-01-02")[0]?.due, "2027-03-01");
  assert.ok(cardHtml(p, [], [dose(3)], "2027-01-02").includes("01/03/2027"));
});
