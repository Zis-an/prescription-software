import { strict as assert } from "node:assert";
import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { dropUnusedVideos, keepVideo, sniffVideo, VIDEO_FILE, videoDir } from "./screen-video";

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(40)]);
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(20), Buffer.from("webm"), Buffer.alloc(20)]);

test("videos are known by their bytes", () => {
  assert.equal(sniffVideo(MP4), "mp4");
  assert.equal(sniffVideo(WEBM), "webm");
  assert.equal(sniffVideo(Buffer.from("<html><script>alert(1)</script>")), null);
  assert.equal(sniffVideo(Buffer.alloc(3)), null);
});

test("an upload is kept per chamber, and deleted once the setup no longer lists it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "screen-video-"));
  process.env.SCREEN_VIDEO_DIR = dir;
  try {
    const up = join(dir, "up");
    const add = async (bytes: Buffer) => {
      await writeFile(up, bytes);
      return keepVideo("c1", up);
    };
    const used = await add(MP4);
    const old = await add(WEBM);
    const fresh = await add(MP4);
    assert.match(used, VIDEO_FILE);
    await assert.rejects(add(Buffer.from("not a video at all")), /MP4 or WebM/);

    const longAgo = new Date(Date.now() - 3 * 86_400_000);
    for (const n of [used, old]) await utimes(join(videoDir("c1"), n), longAgo, longAgo);
    await dropUnusedVideos("c1", [used]);
    assert.deepEqual((await readdir(videoDir("c1"))).sort(), [used, fresh].sort());
  } finally {
    delete process.env.SCREEN_VIDEO_DIR;
    await rm(dir, { recursive: true, force: true });
  }
});
