/**
 * "স্পন্দন", the Bangla voice assistant, shared by the doctor, assistant and admin panels.
 * The microphone is cut into sentences here. Models run on this computer when the desktop app
 * or a helper program offers them, otherwise on the server behind the API (/voice).
 */

const RATE = 16000;
const HELPER = "http://127.0.0.1:8790";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bn = (v) => String(v).replace(/[0-9]/g, (c) => "০১২৩৪৫৬৭৮৯"[c]);

// ---- audio ----

export function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Mono samples at any rate → 16 kHz 16-bit WAV. */
export function encodeWav(samples, rate) {
  const ratio = rate / RATE;
  const n = Math.floor(samples.length / ratio);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const tag = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  tag(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); tag(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  tag(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j++) sum += samples[j];
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sum / (b - a))) * 32767, true);
  }
  return new Uint8Array(buf);
}

/** Finds one spoken sentence in a stream of frames: starts on voice, ends after a pause. */
export function createSegmenter(rate, { pauseMs = 900, maxMs = 15000, floor = 0.004 } = {}) {
  let noise = floor, pre = [], parts = [], loud = 0, quiet = 0, total = 0, voiced = 0, on = false;
  const reset = () => { pre = []; parts = []; loud = quiet = total = voiced = 0; on = false; };
  const take = () => {
    const all = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    const enough = voiced >= 200;
    reset();
    return enough ? all : null;
  };
  return {
    get speaking() { return on; },
    reset,
    finish: () => (on ? take() : null),
    push(frame) {
      let e = 0;
      for (let i = 0; i < frame.length; i++) e += frame[i] * frame[i];
      const rms = Math.sqrt(e / frame.length), ms = (frame.length / rate) * 1000;
      const isVoice = rms > Math.max(0.012, noise * 3);
      if (!on) {
        pre.push(frame);
        while (pre.length * ms > 400) pre.shift();
        if (isVoice) loud += ms;
        else { loud = 0; noise = Math.min(0.05, noise * 0.95 + rms * 0.05); }
        if (loud >= 120) { on = true; parts = pre; pre = []; voiced = loud; total = loud; }
        return { level: rms, done: null };
      }
      parts.push(frame);
      total += ms;
      if (isVoice) { quiet = 0; voiced += ms; } else quiet += ms;
      return { level: rms, done: quiet >= pauseMs || total >= maxMs ? take() : null };
    },
  };
}

async function openMic(onFrame) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(2048, 1, 1);
  node.onaudioprocess = (e) => onFrame(new Float32Array(e.inputBuffer.getChannelData(0)), ctx.sampleRate);
  src.connect(node);
  node.connect(ctx.destination);
  if (ctx.state === "suspended") await ctx.resume();
  return {
    rate: ctx.sampleRate,
    close() {
      node.onaudioprocess = null;
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => {});
    },
  };
}

// ---- engines ----

async function findLocal() {
  const bridge = window.clinicalOSDesktop?.voice;
  if (bridge) {
    try {
      const h = await bridge.start();
      if (h?.ok && h.asr) return { call: (path, body) => bridge.call(path, body), health: h };
    } catch { /* use the server */ }
    return null;
  }
  const call = async (path, body) => {
    const res = await fetch(HELPER + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { signal: AbortSignal.timeout(1500) });
    if (!res.ok) throw new Error("helper");
    return res.json();
  };
  try {
    const h = await call("/health");
    return h?.service === "clinical-os-voice" && h.asr ? { call, health: h } : null;
  } catch {
    return null;
  }
}

// ---- view ----

const CSS = `
:host{all:initial;font-family:"Noto Sans Bengali","Hind Siliguri","Nirmala UI","Segoe UI",sans-serif;color:#17252a;font-size:14px;line-height:1.5}
*{box-sizing:border-box;font-family:inherit}
button{font:inherit;cursor:pointer;border:1px solid #c9d5d8;background:#fff;color:#17252a;border-radius:8px;padding:5px 12px}
button:hover{background:#eef4f5}button:disabled{opacity:.5;cursor:default}
button:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible{outline:2px solid #0f766e;outline-offset:1px}
.pri{background:#0f766e;border-color:#0f766e;color:#fff}.pri:hover{background:#0b5f58}
.fab{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border-radius:17px;border-color:#0f766e;color:#0f766e;font-weight:600;white-space:nowrap}
.fab.float{position:fixed;right:20px;bottom:76px;z-index:9000;box-shadow:0 4px 14px #0003}
.fab.live{background:#b42318;border-color:#b42318;color:#fff}
.fab.armed::after{content:"";width:8px;height:8px;border-radius:50%;background:#d97706}
.fab svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
.panel{position:fixed;right:16px;top:64px;z-index:11000;width:min(380px,calc(100vw - 24px));max-height:calc(100vh - 84px);display:flex;flex-direction:column;background:#fff;border:1px solid #c9d5d8;border-radius:14px;box-shadow:0 12px 40px #0003;overflow:hidden}
.panel.low{top:auto;bottom:120px;max-height:calc(100vh - 140px)}
[hidden]{display:none!important}
header{display:flex;align-items:center;gap:4px;padding:10px 12px;border-bottom:1px solid #e3eaec}
header b{flex:1;font-size:16px}header small{color:#5b6b70;font-weight:400;margin-left:6px}
header button{border:0;padding:4px 8px;color:#41545a}
.body{padding:14px;overflow:auto;display:flex;flex-direction:column;gap:10px;min-height:120px}
.talk{display:flex;flex-direction:column;gap:10px}
.opts{display:flex;flex-direction:column;gap:6px}
.mic{align-self:center;width:68px;height:68px;border-radius:50%;padding:0;display:grid;place-items:center;flex:none;transition:box-shadow .08s}
.mic svg{width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
.mic.live{background:#b42318;border-color:#b42318}
.state{text-align:center;color:#5b6b70;margin:0;min-height:21px}
.heard{align-self:flex-end;background:#e6f2f1;border-radius:12px 12px 2px 12px;padding:6px 11px;margin:0;max-width:90%}
.reply{background:#f3f6f7;border-radius:12px 12px 12px 2px;padding:8px 12px;margin:0;font-size:15px}
.row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
ul{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px}
li{padding:4px 8px;border-left:3px solid #c9d5d8;font-size:13px;overflow-wrap:anywhere}
li.mem{display:flex;gap:8px;align-items:center;justify-content:space-between}li.mem button,header button{flex:none;white-space:nowrap}
.opts button{width:100%;text-align:left}
.link{border:0;background:none;color:#0f766e;padding:2px 4px;font-size:13px;text-decoration:underline}
form{display:flex;gap:6px}
input[type=text],select{flex:1;min-width:0;font:inherit;padding:6px 9px;border:1px solid #c9d5d8;border-radius:8px;background:#fff;color:inherit}
label.sw{display:flex;gap:8px;align-items:center;font-size:13px;color:#41545a}
.muted{color:#5b6b70;font-size:13px;margin:0}
footer{border-top:1px solid #e3eaec;padding:7px 12px;font-size:11.5px;color:#5b6b70;background:#f8fafa;max-height:40vh;overflow:auto;flex:none}
footer a{color:#0f5f59}
footer p{margin:6px 0 0}
summary{cursor:pointer}
@media (max-width:1500px){.fab.tight{padding:0 9px}.fab.tight span{display:none}}
@media print{.fab,.panel{display:none}}
`;
const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "on") n.addEventListener("click", v);
    else if (k === "class") n.className = v;
    else if (k === "html") n.innerHTML = v;
    else if (v !== undefined && v !== false) n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return n;
}
const btn = (text, on, cls) => el("button", { type: "button", class: cls, on }, text);
const link = (text, href) => el("a", {
  href, target: "_blank", rel: "noopener noreferrer",
  on: (e) => {
    const d = window.clinicalOSDesktop;
    if (d?.openExternal) { e.preventDefault(); void d.openExternal(href); }
  },
}, text);
const store = {
  get: (k) => { try { return localStorage.getItem(`cos.voice.${k}`); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(`cos.voice.${k}`, v); } catch { /* private mode */ } },
};

/**
 * @param {{api:(path:string,init?:object)=>Promise<any>, mount?:Element|null, context?:()=>object, act?:(a:object)=>Promise<{ok:boolean,reply?:string}>, changed?:()=>void}} o
 */
export function mountVoiceAssistant(o) {
  let dead = false, cfg = null, local = null, host = null, layer = null;
  let mic = null, seg = null, mode = "idle", handsFree = false, timer = 0, audio = null, stopAudio = null, gen = 0, opening = null;
  let muted = store.get("muted") === "1";
  let last = null, view = "talk", byVoice = false;
  const ui = {};

  const post = (path, body) => o.api(path, { method: "POST", body: JSON.stringify(body ?? {}) });

  function setMode(m, text) {
    mode = m;
    if (!host) return;
    const live = m === "listen";
    ui.fab.classList.toggle("live", live);
    ui.fab.classList.toggle("armed", handsFree && !live);
    ui.mic.classList.toggle("live", live);
    ui.mic.disabled = m === "think";
    ui.mic.setAttribute("aria-label", live ? "শোনা শেষ করুন" : "কথা বলুন");
    if (!live) ui.mic.style.boxShadow = "";
    ui.state.textContent = text ?? { listen: "শুনছি… বলুন", think: "বুঝছি…", speak: "বলছি…", idle: handsFree ? `“${cfg.name}” বলে ডাকুন` : "বোতাম চেপে বলুন (Alt+V)" }[m];
  }

  // microphone
  async function ensureMic() {
    if (mic) return true;
    opening ??= openMic(onFrame).then((m) => {
      if (dead) { m.close(); return false; }
      mic = m;
      seg = createSegmenter(m.rate);
      return true;
    }).catch(() => false).finally(() => { opening = null; });
    const ok = await opening;
    if (!ok && !dead) setMode("idle", "মাইক্রোফোন চালু করা যায়নি। অনুমতি দিন, অথবা লিখে জানান।");
    return ok;
  }
  function releaseMic() {
    clearTimeout(timer);
    if (handsFree && !dead) { seg?.reset(); return; }
    mic?.close();
    mic = seg = null;
  }
  function onFrame(frame) {
    if (!seg || (mode !== "listen" && !(mode === "idle" && handsFree))) return;
    const { level, done } = seg.push(frame);
    if (mode === "listen") ui.mic.style.boxShadow = `0 0 0 ${Math.min(16, 4 + level * 160)}px #b4231833`;
    if (done) heard(done);
  }
  function heard(samples) {
    const wake = mode !== "listen";
    const wav = toBase64(encodeWav(samples, mic.rate));
    byVoice = true;
    void turn({ audio: wav }, wake);
  }
  async function listen() {
    hush();
    const g = ++gen;
    if (!(await ensureMic()) || g !== gen) return;
    seg.reset();
    setMode("listen");
    clearTimeout(timer);
    const wait = () => {
      if (seg?.speaking) { timer = setTimeout(wait, 1000); return; }
      if (mode === "listen") { setMode("idle", handsFree ? undefined : "কিছু শুনিনি। আবার চেপে বলুন।"); releaseMic(); }
    };
    timer = setTimeout(wait, 7000);
  }
  function micPressed() {
    if (mode === "listen") {
      const s = seg?.finish();
      if (s) heard(s);
      else { gen++; setMode("idle"); releaseMic(); }
    } else if (mode !== "think") void listen();
  }

  // speaker
  function hush() { stopAudio?.(); }
  function play(b64) {
    hush();
    if (!b64 || muted || dead) return Promise.resolve();
    return new Promise((resolve) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
      audio = new Audio(url);
      const end = () => { audio?.pause(); audio = null; stopAudio = null; URL.revokeObjectURL(url); resolve(); };
      stopAudio = end;
      audio.onended = audio.onerror = end;
      audio.play().catch(end);
    });
  }
  async function voiceFor(text, ready) {
    if (muted || !text) return null;
    try {
      return local ? (await local.call("/speak", { text: (ready || text).slice(0, 600) })).audio : (await post("/voice/speak", { text: text.slice(0, 600) })).audio;
    } catch { return null; }
  }

  // one exchange
  async function ask(input, wake) {
    const c = o.context?.() ?? {};
    const names = (rows, max) =>
      Array.isArray(rows)
        ? rows
            .filter((x) => x && typeof x.id === "string" && typeof x.title === "string" && x.id.trim() && x.title.trim())
            .slice(0, max)
            .map((x) => ({ id: x.id.trim().slice(0, 48), title: x.title.trim().slice(0, 80) }))
        : [];
    const lists = names(c.lists, 24);
    const forms = names(c.forms, 32);
    const ctx = {
      ...(UUID.test(c.chamberId || "") ? { chamberId: c.chamberId } : {}),
      ...(UUID.test(c.patientId || "") ? { patientId: c.patientId } : {}),
      ...(c.editor ? { editor: true } : {}),
      ...(lists.length ? { lists } : {}),
      ...(forms.length ? { forms } : {}),
    };
    if (!local) return post("/voice/turn", { ...ctx, ...input, ...(wake ? { wake: true } : {}) });
    let body = { ...ctx, ...input, engine: "local" };
    if (input.audio) {
      const h = await local.call("/transcribe", { audio: input.audio, wake });
      if (wake && !h.woke) return { status: "ignored" };
      if (h.woke && !h.text) return { status: "ask", heard: "", reply: "জি, বলুন।", speak: "জি, বলুন।", listen: true };
      if (!h.text) return { status: "unknown", heard: "", reply: "কিছু শুনতে পাইনি। আরেকবার বলুন।", speak: "কিছু শুনতে পাইনি। আরেকবার বলুন।" };
      body = { ...ctx, text: h.text.slice(0, 400), engine: "local" };
    }
    const computed = [];
    for (let i = 0; i <= 4; i++) {
      const r = await post("/voice/turn", { ...body, computed });
      if (r.status !== "need") return r;
      if (i === 4) break;
      computed.push(await local.call(`/${r.need.op}`, r.need.body).catch(() => ({ down: true })));
    }
    throw new Error("no answer");
  }

  async function turn(input, wake = false) {
    const g = ++gen;
    clearTimeout(timer);
    hush();
    if (!wake) releaseMic();
    setMode("think", wake ? `“${cfg.name}” বলে ডাকুন` : undefined);
    let r;
    try {
      r = await ask(input, wake);
    } catch (e) {
      if (g !== gen || dead) return;
      if (wake) { setTimeout(() => g === gen && setMode("idle"), 3000); return; }
      r = { status: "unknown", heard: "", reply: /too many/i.test(e?.message || "") ? "একটু বেশি বলা হয়ে গেছে। এক মিনিট পরে চেষ্টা করুন।" : "সার্ভারের সাথে যোগাযোগ করা যায়নি।" };
    }
    if (dead) return;
    if (r.status === "ignored") { if (g === gen) { seg?.reset(); setMode("idle"); } return; }
    if (wake) open(false);
    let sound = r.audio, spoken = r.speak;
    if (r.client) {
      const res = o.act ? await Promise.resolve(o.act(r.client)).catch(() => ({ ok: false })) : { ok: false };
      if (!res.ok || res.reply) { r = { ...r, reply: res.reply || "কাজটি করা হয়নি। পর্দায় দেখুন।" }; spoken = ""; }
      sound = null;
    }
    if (r.changed) o.changed?.();
    if (dead) return;
    last = r;
    view = "talk";
    render();
    setMode("speak");
    if (!sound && (local || r.client)) sound = await voiceFor(r.reply, spoken);
    if (g !== gen) return;
    await play(sound);
    if (g !== gen || dead) return;
    setMode("idle");
    seg?.reset();
    if (r.listen && byVoice && !ui.panel.hidden) void listen();
  }

  let pressed = null;
  // A second click would be answered "too late" and hide what the first one did.
  const press = (answer) => {
    if (pressed === last) return;
    pressed = last;
    byVoice = false;
    void turn({ press: { turn: last.turn, answer } });
  };

  async function teach(body, note) {
    try {
      const r = await post("/voice/teach", body);
      note.textContent = r.learned ? "বুঝেছি। পরেরবার এটা কাজে লাগাব।" : "এই কথাটা মনে রাখা গেল না।";
    } catch { note.textContent = "এখন শেখা গেল না।"; }
  }

  function teachBox() {
    const box = el("div", { class: "row" });
    const note = el("p", { class: "muted", role: "status" });
    const pick = () => {
      const sel = el("select", { "aria-label": "কী বলতে চেয়েছিলেন" }, el("option", { value: "" }, "কী বলতে চেয়েছিলেন?"),
        cfg.commands.filter((c) => c.code !== last.code).map((c) => el("option", { value: c.code }, c.title)));
      sel.addEventListener("change", () => { if (sel.value) { box.replaceChildren(note); void teach({ ...(last.turn ? { turn: last.turn } : {}), code: sel.value }, note); } });
      box.replaceChildren(sel);
      sel.focus();
    };
    const fix = () => {
      const inp = el("input", { type: "text", value: last.heard, "aria-label": "যা বলেছিলেন", maxlength: 400 });
      const f = el("form", {}, inp, el("button", { type: "submit", class: "pri" }, "ঠিক করুন"));
      f.style.width = "100%";
      let sent = false;
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const meant = inp.value.trim();
        if (sent || !meant || meant === last.heard) return;
        sent = true;
        if (last.code !== "add_medicine" && last.code !== "add_rx_item" && last.code !== "remove_rx_item" && last.code !== "edit_rx_item") await post("/voice/teach", { heard: last.heard, meant }).catch(() => {});
        byVoice = false;
        void turn({ text: meant });
      });
      box.replaceChildren(f);
      inp.focus();
    };
    if (last.heard && (last.status === "unknown" || (last.status === "done" && last.turn))) {
      if (last.code !== "add_medicine" && last.code !== "add_rx_item" && last.code !== "remove_rx_item" && last.code !== "edit_rx_item") box.append(btn(last.status === "unknown" ? "কী চেয়েছিলেন শিখিয়ে দিন" : "ভুল বুঝেছে?", pick, "link"));
      box.append(btn("শোনা কথা ঠিক করুন", fix, "link"));
    }
    return box;
  }

  function render() {
    const b = ui.talk;
    b.replaceChildren();
    ui.main.hidden = view !== "talk";
    ui.side.hidden = view === "talk";
    if (!last) {
      const hints = (cfg.hints && cfg.hints.length ? cfg.hints : cfg.commands.slice(0, 3).map((c) => c.example));
      b.append(el("p", { class: "muted" }, "যেমন বলতে পারেন:"), el("ul", {}, hints.map((c) => el("li", {}, c))));
      return;
    }
    if (last.heard) b.append(el("p", { class: "heard" }, last.heard));
    b.append(el("p", { class: "reply", role: "status" }, last.reply));
    if (last.status === "confirm") b.append(el("div", { class: "row" }, btn("হ্যাঁ", () => press("yes"), "pri"), btn("না", () => press("no"))));
    if (last.status === "choose") b.append(el("div", { class: "opts" }, last.options.map((x, i) => btn(`${bn(i + 1)}. ${x.label}`, () => press(x.value)))));
    if (last.status === "choose" || (last.status === "ask" && last.turn)) b.append(el("div", { class: "row" }, btn("বাতিল", () => press("cancel"))));
    if (last.items?.length) b.append(el("ul", {}, last.items.map((t) => el("li", {}, t))));
    b.append(teachBox());
  }

  function showHelp() {
    if (view === "help") { view = "talk"; return render(); }
    view = "help";
    ui.side.replaceChildren(el("b", {}, "যা বলতে পারেন"), el("ul", {}, cfg.commands.map((c) => el("li", {}, el("b", {}, c.title), el("br"), `“${c.example}”`)),
      el("li", {}, el("b", {}, "কিছু মনে রাখা"), el("br"), "“মনে রাখো, আমার চেম্বার শুক্রবার বন্ধ”")));
    render();
  }

  async function showMemory(again) {
    if (view === "memory" && !again) { view = "talk"; return render(); }
    view = "memory";
    ui.side.replaceChildren(el("p", { class: "muted" }, "আনছি…"));
    render();
    let list;
    try { list = await o.api("/voice/memory"); } catch { ui.side.replaceChildren(el("p", { class: "muted" }, "আনা গেল না।")); return; }
    if (view !== "memory") return;
    const kinds = { phrase: "আপনার বলার ধরন", fix: "উচ্চারণের সংশোধন", note: "মনে রাখা কথা", unknown: "যা বুঝতে পারেনি" };
    const pretty = (t) => t.replace(/রোগীনাম/g, "[নাম]").replace(/(^| )সংখ্যা(?= |$)/g, "$1[সংখ্যা]").replace(/জিনিস/g, "[পরীক্ষা]");
    const del = async (id) => { await o.api(`/voice/memory${id ? `/${id}` : ""}`, { method: "DELETE" }).catch(() => {}); void showMemory(true); };
    const out = [el("p", { class: "muted" }, "এগুলো শুধু আপনার জন্য। রোগীর নাম আর নম্বর এখানে রাখা হয় না।")];
    for (const [k, title] of Object.entries(kinds)) {
      const rows = list.filter((m) => m.kind === k);
      if (!rows.length) continue;
      out.push(el("b", {}, title), el("ul", {}, rows.slice(0, 50).map((m) => el("li", { class: "mem" },
        el("span", {}, k === "note" ? m.text : pretty(m.text), m.means ? ` → ${m.means}` : "", k === "phrase" && !m.trusted ? " (শিখছে)" : ""),
        el("button", { type: "button", class: "link", "aria-label": "মুছুন", on: () => del(m.id) }, "মুছুন")))));
    }
    if (!list.length) out.push(el("p", { class: "muted" }, "এখনো কিছু শেখেনি।"));
    else {
      const all = btn("সব মুছে ফেলুন", () => { if (all.dataset.sure) void del(); else { all.dataset.sure = "1"; all.textContent = "নিশ্চিত? আবার চাপুন"; } });
      out.push(all);
    }
    ui.side.replaceChildren(...out);
  }

  function credits() {
    const [asr] = cfg.credits;
    return el("footer", {}, el("details", {},
      el("summary", {}, `${asr.use}: `, link(asr.name, asr.url), ` · ${asr.by} · `, link(asr.license, asr.licenseUrl)),
      cfg.credits.map((c) => el("p", {}, el("b", {}, `${c.use}: `), link(c.name, c.url), ` by ${c.by}, `, link(c.license, c.licenseUrl), `. ${c.note}`))));
  }

  function open(start = true) {
    ui.panel.hidden = false;
    ui.fab.setAttribute("aria-expanded", "true");
    if (!local) void post("/voice/warm").catch(() => {});
    else void local.call("/warm", { role: cfg.role }).catch(() => {});
    if (start && mode === "idle") void listen();
  }
  function close() {
    gen++;
    hush();
    ui.panel.hidden = true;
    ui.fab.setAttribute("aria-expanded", "false");
    setMode("idle");
    releaseMic();
  }

  function build() {
    host = el("span", { "data-voice-assistant": "" });
    const root = host.attachShadow({ mode: "open" });
    const inline = !!o.mount;
    ui.fab = el("button", { type: "button", class: `fab${inline ? (o.compact ? " tight" : "") : " float"}`, title: `${cfg.name}: ভয়েস সহকারী (Alt+V)`, "aria-label": `${cfg.name}: ভয়েস সহকারী`, "aria-expanded": "false", html: MIC, on: () => (ui.panel.hidden ? open() : close()) }, el("span", {}, cfg.name));
    ui.mic = el("button", { type: "button", class: "mic pri", html: MIC, on: micPressed });
    ui.state = el("p", { class: "state", "aria-live": "polite" });
    ui.talk = el("div", { class: "talk" });
    const inp = el("input", { type: "text", placeholder: "অথবা এখানে লিখুন", "aria-label": "লিখে জানান", maxlength: 400 });
    const form = el("form", {}, inp, el("button", { type: "submit" }, "পাঠান"));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = inp.value.trim();
      if (!text || mode === "think") return;
      inp.value = "";
      byVoice = false;
      void turn({ text });
    });
    const sw = el("input", { type: "checkbox" });
    sw.addEventListener("change", async () => {
      handsFree = sw.checked;
      if (handsFree && !(await ensureMic())) { handsFree = sw.checked = false; return; }
      if (mode === "idle") { setMode("idle"); releaseMic(); }
    });
    const canWake = !!local || cfg.serverWake;
    ui.main = el("div", { class: "body" }, ui.mic, ui.state, ui.talk, form,
      canWake ? el("label", { class: "sw", title: local ? "কথা এই কম্পিউটারেই যাচাই হয়।" : "শোনা প্রতিটি কথা যাচাইয়ের জন্য সার্ভারে যায়, জমা থাকে না।" }, sw, `“${cfg.name}” বলে ডাকলেই শুনবে`) : null);
    ui.side = el("div", { class: "body", hidden: true });
    const mute = btn(muted ? "🔇" : "🔊", () => { muted = !muted; store.set("muted", muted ? "1" : "0"); mute.textContent = muted ? "🔇" : "🔊"; if (muted) hush(); });
    mute.title = "উত্তরের শব্দ চালু/বন্ধ";
    mute.setAttribute("aria-label", mute.title);
    const x = btn("✕", close);
    x.setAttribute("aria-label", "বন্ধ করুন");
    ui.panel = el("section", { class: `panel${inline ? "" : " low"}`, role: "dialog", "aria-label": "ভয়েস সহকারী", lang: "bn", hidden: true },
      el("header", {}, el("b", {}, cfg.name, el("small", {}, local ? "এই কম্পিউটারে" : "")), mute, btn("সাহায্য", showHelp), btn("যা শিখেছে", () => showMemory()), x),
      ui.main, ui.side, credits());
    // Typing here must not trigger the page's shortcuts.
    ui.panel.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { close(); ui.fab.focus(); }
      if (!(e.altKey && e.code === "KeyV")) e.stopPropagation();
    });
    root.append(el("style", {}, CSS), ui.fab);
    (o.mount || document.body).append(host);
    // Outside the header, so the page's own layers cannot cover it.
    layer = el("div", { "data-voice-panel": "" });
    layer.attachShadow({ mode: "open" }).append(el("style", {}, CSS), ui.panel);
    document.body.append(layer);
    render();
    setMode("idle");
  }

  const onKey = (e) => {
    if (!host || !e.altKey || e.ctrlKey || e.code !== "KeyV") return;
    e.preventDefault();
    if (ui.panel.hidden) open();
    else micPressed();
  };

  (async () => {
    try { cfg = await o.api("/voice/config"); } catch { return; }
    if (dead || !cfg?.enabled) return;
    // A browser looks for a helper on this computer only after it was opened once with ?voiceHelper=1.
    const opt = new URLSearchParams(location.search).get("voiceHelper");
    if (opt === "1" || opt === "0") store.set("helper", opt);
    if (window.clinicalOSDesktop?.voice || store.get("helper") === "1") local = await findLocal();
    if (dead || (!local && !cfg.server)) return;
    build();
    window.addEventListener("keydown", onKey);
  })();

  return {
    destroy() {
      dead = true;
      gen++;
      handsFree = false;
      hush();
      releaseMic();
      window.removeEventListener("keydown", onKey);
      host?.remove();
      layer?.remove();
      host = layer = null;
    },
  };
}
