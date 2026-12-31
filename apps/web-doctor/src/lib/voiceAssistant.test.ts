import assert from "node:assert/strict";
import test from "node:test";
import { createSegmenter, encodeWav } from "../../../shared/voice-assistant.mjs";

const RATE = 48000;
const frame = (amp: number) => Float32Array.from({ length: 2048 }, (_, i) => amp * Math.sin(i / 10));

test("audio is sent as 16 kHz mono WAV", () => {
  const wav = encodeWav(new Float32Array(RATE), RATE);
  const v = new DataView(wav.buffer);
  assert.equal(new TextDecoder().decode(wav.slice(0, 4)), "RIFF");
  assert.equal(v.getUint32(24, true), 16000);
  assert.equal(v.getUint32(40, true), 32000);
});

test("a sentence ends after a pause, and a click is not a sentence", () => {
  const s = createSegmenter(RATE);
  const run = (amp: number, n: number) => Array.from({ length: n }, () => s.push(frame(amp)).done).filter(Boolean);
  assert.equal(run(0.002, 20).length, 0);
  assert.equal(run(0.3, 1).length + run(0.002, 30).length, 0);
  assert.equal(run(0.2, 20).length, 0);
  assert.ok(s.speaking);
  assert.equal(run(0.002, 30).length, 1);
  assert.ok(!s.speaking);
});
