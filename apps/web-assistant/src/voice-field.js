/**
 * Field-level headset dictation for assistant desk forms.
 * Focus a field (or click its Mic), speak, transcript is applied to that control.
 */

function speechCtor() {
  return (
    window.SpeechRecognition ||
    window.webkitSpeechRecognition ||
    null
  );
}

function normalizeSex(transcript) {
  const t = transcript.toLowerCase().trim();
  if (/\b(female|woman|girl|f)\b/.test(t)) return "female";
  if (/\b(male|man|boy|m)\b/.test(t) && !/\bfemale\b/.test(t)) return "male";
  if (/\b(other|others|non[-\s]?binary|prefer not|unspecified)\b/.test(t)) return "others";
  return null;
}

function extractNumber(transcript) {
  const m = String(transcript).replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  return m ? m[0] : null;
}

export function applyTranscriptToControl(el, transcript) {
  const raw = String(transcript || "").trim();
  if (!el || !raw) return false;

  if (el.tagName === "SELECT") {
    const sex = el.name === "sex" ? normalizeSex(raw) : null;
    if (sex) {
      const opt = [...el.options].find((o) => o.value.toLowerCase() === sex);
      if (opt) {
        el.value = opt.value;
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      }
    }
    const lower = raw.toLowerCase();
    const byText = [...el.options].find(
      (o) =>
        o.value.toLowerCase() === lower ||
        o.textContent.trim().toLowerCase() === lower
    );
    if (byText) {
      el.value = byText.value;
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }
    return false;
  }

  if (el.type === "number" || el.name === "ageYears" || el.name === "feeBdt" || el.name === "pulse") {
    const n = extractNumber(raw);
    if (!n) return false;
    el.value = n;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  const next = el.value?.trim() ? `${el.value.trim()} ${raw}` : raw;
  el.value = next;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

let activeRec = null;
let activeBtn = null;

function stopActive() {
  try {
    activeRec?.stop();
  } catch {
    /* ignore */
  }
  activeRec = null;
  if (activeBtn) {
    activeBtn.classList.remove("listening");
    activeBtn.setAttribute("aria-pressed", "false");
    activeBtn.title = "Dictate with headset / mic";
    activeBtn = null;
  }
}

export function startDictationFor(el, btn) {
  const SR = speechCtor();
  if (!SR) {
    window.alert(
      "Voice dictation needs a microphone. Use the desktop app or a Chromium browser, and allow mic access."
    );
    return;
  }
  if (!el) return;

  if (activeBtn === btn && activeRec) {
    stopActive();
    return;
  }
  stopActive();

  const rec = new SR();
  rec.lang = "en-US";
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (ev) => {
    const said = ev.results?.[0]?.[0]?.transcript || "";
    applyTranscriptToControl(el, said);
  };
  rec.onerror = () => stopActive();
  rec.onend = () => stopActive();

  activeRec = rec;
  activeBtn = btn;
  btn.classList.add("listening");
  btn.setAttribute("aria-pressed", "true");
  btn.title = "Listening… click to stop";
  el.focus();
  try {
    rec.start();
  } catch {
    stopActive();
    window.alert("Could not start microphone. Check headset permissions.");
  }
}

function wrapControl(el) {
  if (el.dataset.voiceReady === "1") return;
  if (el.type === "password" || el.type === "hidden" || el.type === "checkbox") return;
  if (el.id === "chamber") return; // chamber picker is not dictated

  const host = el.closest("label.field") || el.parentElement;
  if (!host || host.querySelector(".voice-mic")) {
    el.dataset.voiceReady = "1";
    return;
  }

  el.dataset.voiceReady = "1";
  host.classList.add("voice-field");

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "voice-mic";
  btn.textContent = "Mic";
  btn.title = "Dictate with headset / mic";
  btn.setAttribute("aria-label", "Dictate into this field");
  btn.setAttribute("aria-pressed", "false");
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    startDictationFor(el, btn);
  });

  const span = host.querySelector(":scope > span");
  if (span) {
    const head = document.createElement("div");
    head.className = "field-head";
    span.replaceWith(head);
    head.appendChild(span);
    head.appendChild(btn);
  } else {
    host.insertBefore(btn, el);
  }

  el.addEventListener("keydown", (e) => {
    if (e.altKey && (e.key === "m" || e.key === "M")) {
      e.preventDefault();
      startDictationFor(el, btn);
    }
  });
}

export function enableVoiceFields(root = document) {
  if (!speechCtor()) {
    const tip = document.getElementById("voice-tip");
    if (tip) tip.hidden = false;
    return;
  }
  root
    .querySelectorAll(
      "#desk input:not([type=password]):not([type=hidden]):not([type=checkbox]), #desk textarea, #desk select"
    )
    .forEach((el) => wrapControl(el));
}
