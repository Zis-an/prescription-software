import { strict as assert } from "node:assert";
import { test } from "node:test";
import { banglaName, banglaNumber, banglaNumbers, englishName, knownWord, romanize, soundOut } from "./bangla-names";
import { DEFAULT_SETUP, normalizeSetup } from "./queue-rules";
import { callLines, callText, pieces, spokenName, textLines, Throttle, VoiceMaker, voiceScript, xml } from "./queue-voice";

const nfc = (s: string) => s.normalize("NFC");
const voice = DEFAULT_SETUP.voice;

test("names typed in English letters are read in Bangla", () => {
  const cases: Array<[string, string]> = [
    ["Md. Zahidul Islam", "মোহাম্মদ জাহিদুল ইসলাম"],
    ["Mst. Nusrat Jahan", "মোসাম্মত নুসরাত জাহান"],
    ["TAHMID CHOWDHURY", "তাহমিদ চৌধুরী"],
    ["A.K.M Fazlul Karim", "এ কে এম ফজলুল করিম"],
    ["Tarek (cabin 2)", "তারেক"],
    ["মোঃ রহিম", "মোহাম্মদ রহিম"],
    ["Rahima B.", "রহিমা"],
    ["রহিমা বে.", "রহিমা"],
    ["Baby of Rina", "রিনা এর বেবি"],
  ];
  for (const [name, want] of cases) assert.equal(nfc(banglaName(name)), nfc(want), name);
});

test("spelling variants, name endings and the learned list are found", () => {
  assert.equal(knownWord("tasneem"), nfc("তাসনিম"));
  assert.equal(knownWord("rakibuzzaman"), nfc("রাকিবুজ্জামান"));
  assert.ok(knownWord("biswajit"), "assets/names/en-bn.txt is loaded");
  assert.match(soundOut("mumtaseen"), /^মুমতাসিন$/);
  assert.match(banglaName("Xyzzy Qwerty"), /^[\u0980-\u09ff ]+$/);
});

test("the English voice gets English letters and whole titles", () => {
  assert.equal(englishName("Md. RAKIB Hasan"), "Mohammad Rakib Hasan");
  assert.equal(englishName("মোঃ রহিম"), "Mohammad Rahim");
  assert.equal(romanize("তানভীর"), "tanvir");
  assert.equal(spokenName({ name: "Karim", nameBn: "করীম" }, "bn"), "করীম");
});

test("serial numbers are read as Bangla words", () => {
  assert.equal(banglaNumber(12), "বারো");
  assert.equal(banglaNumber(99), "নিরানব্বই");
  assert.equal(banglaNumber(105), "একশো পাঁচ");
  assert.equal(banglaNumbers("রুম ৫, 7:30"), "রুম পাঁচ, 7:30");
  for (let n = 0; n < 100; n++) assert.ok(banglaNumber(n));
});

test("a call is one whole sentence per language", () => {
  const p = { serial: 12, name: "Rahima Begum", nameBn: "" };
  assert.equal(callText(voice.textBn, p, "bn"), "সিরিয়াল নম্বর বারো, রহিমা বেগম, অনুগ্রহ করে ডাক্তারের রুমে আসুন।");
  assert.equal(callText(voice.textEn, { ...p, name: "" }, "en"), "Serial number 12, please come to the doctor's room.");
  const s = callLines({ ...voice, repeat: 2 }, "both", p, { serial: 13, name: "Karim", nameBn: "" });
  assert.deepEqual(s.lines.map((l) => l.lang), ["bn", "en", "bn", "en"]);
  assert.deepEqual(s.play, [0, 1, 0, 1, 2, 3]);
});

test("announcements are read in the language they are written in", () => {
  assert.deepEqual(textLines("both", "Wait.", "অপেক্ষা করুন।").lines.map((l) => l.lang), ["bn", "en"]);
  assert.deepEqual(textLines("bn", "Back soon").lines.map((l) => l.lang), ["en"]);
  assert.equal(textLines("en", "১০ মিনিট অপেক্ষা করুন").lines[0].text, "দশ মিনিট অপেক্ষা করুন");
});

test("text sent to the voice service is escaped and cut to size", () => {
  assert.equal(xml(`<b>&"'`), "&lt;b&gt;&amp;&quot;&apos;");
  const parts = pieces("word, ".repeat(100));
  assert.ok(parts.length > 1 && parts.every((p) => p.length <= 180));
});

test("with the online voice off, the text still comes back", async () => {
  assert.equal(normalizeSetup({}).voice.online, true);
  assert.equal(normalizeSetup({ voice: { speaker: "robot" } }).voice.speaker, "female");
  const s = await voiceScript(textLines("bn", "", "শব্দ চালু আছে।"), { ...voice, online: false });
  assert.deepEqual(s.clips, [{ lang: "bn", text: "শব্দ চালু আছে।", audio: null, speed: 1 }]);
});

const mp3 = Buffer.alloc(1000, 1);
const line = { lang: "bn" as const, text: "রহিমা বেগম" };

test("a dropped request is tried again, and the audio is kept", async () => {
  let tries = 0;
  const m = new VoiceMaker({ edge: async () => { if (++tries === 1) throw new Error("closed"); return mp3; }, google: async () => mp3 }, 1);
  assert.ok(await m.audio(line, voice));
  assert.ok(await m.audio(line, voice));
  assert.equal(tries, 2);
});

test("when the service refuses, it is left alone and the backup speaks", async () => {
  let tries = 0;
  const m = new VoiceMaker({ edge: async () => { tries++; throw new Error("Edge TTS WebSocket error: Unexpected server response: 429"); }, google: async () => mp3 }, 1);
  assert.ok(await m.audio(line, voice));
  assert.ok(await m.audio({ ...line, text: "করিম" }, voice));
  assert.equal(tries, 1);
});

test("when no service answers, the call comes back as text", async () => {
  const down = async (): Promise<Buffer> => { throw new Error("offline"); };
  const s = await voiceScript({ lines: [line], play: [0] }, voice, new VoiceMaker({ edge: down, google: down }, 1));
  assert.deepEqual(s.clips, [{ ...line, audio: null, speed: 1 }]);
});

test("requests to the voice service are capped", async () => {
  const t = new Throttle(2, 3);
  let now = 0;
  let most = 0;
  const job = async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return 1; };
  assert.deepEqual(await Promise.all([1, 2, 3, 4].map(() => t.run(job))), [1, 1, 1, null]);
  assert.equal(most, 2);
});
test("the opening clip comes first and the rest follows", async () => {
  let open = () => {};
  const gate = new Promise<void>((r) => (open = r));
  const m = new VoiceMaker({ edge: async (_v, text) => { if (text === "two") await gate; return mp3; }, google: async () => mp3 }, 1, 5000);
  const script = { lines: [line, { lang: "en" as const, text: "two" }], play: [0, 1] };
  const first = await voiceScript(script, voice, m, "first");
  assert.ok(first.clips[0].audio && first.clips[1].later);
  open();
  const rest = await voiceScript(script, voice, m, "rest");
  assert.ok(!rest.clips[0].audio && rest.clips[1].audio);
});

test("a slow voice gives way to the backup", async () => {
  const asked: string[] = [];
  const m = new VoiceMaker({ edge: (v) => { asked.push(v); return v.startsWith("bn-BD") ? new Promise<Buffer>(() => {}) : Promise.resolve(mp3); }, google: async () => mp3 }, 1, 10);
  assert.ok(await m.audio(line, voice));
  assert.deepEqual(asked.map((v) => v.slice(0, 5)), ["bn-BD", "bn-IN"]);
});
