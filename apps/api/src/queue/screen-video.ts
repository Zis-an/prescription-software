/**
 * Videos uploaded for the waiting-room screen (health tips, notices, ads).
 * Files are on disk, one folder per chamber (SCREEN_VIDEO_DIR, default
 * uploads/screen-videos); the chamber's screen setup lists the ones in use.
 */

import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { mkdir, open, readdir, rename, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { BadRequestException } from "@nestjs/common";
import { diskStorage } from "multer";

export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
export const MAX_CHAMBER_BYTES = 2 * 1024 * 1024 * 1024;
/** An uploaded video whose setup was never saved is kept this long. */
const KEEP_UNSAVED_MS = 24 * 3_600_000;

/** The name a video is stored under, and its `src` in the setup. */
export const VIDEO_FILE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|webm)$/;

const root = () => String(process.env.SCREEN_VIDEO_DIR || "").trim() || join(process.cwd(), "uploads", "screen-videos");
export const videoDir = (chamberId: string) => join(root(), chamberId);

/** Uploads go to disk as they arrive: a video does not fit in memory. */
export const videoUpload = {
  storage: diskStorage({
    destination: (_req, _file, done) => {
      const dir = join(root(), "incoming");
      try {
        mkdirSync(dir, { recursive: true });
        done(null, dir);
      } catch (e) {
        done(e as Error, dir);
      }
    },
    filename: (_req, _file, done) => done(null, randomUUID()),
  }),
  limits: { fileSize: MAX_VIDEO_BYTES, files: 1 },
};

/** The kind of video, from its first bytes: what the browser says about a file is not trusted. */
export function sniffVideo(b: Buffer): "mp4" | "webm" | null {
  if (b.length < 12) return null;
  if (b.toString("latin1", 4, 8) === "ftyp") return "mp4";
  if (b.readUInt32BE(0) === 0x1a45dfa3 && b.subarray(0, 64).includes("webm")) return "webm";
  return null;
}

async function chamberFiles(chamberId: string) {
  const dir = videoDir(chamberId);
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => VIDEO_FILE.test(n));
  const files = await Promise.all(names.map(async (name) => ({ name, info: await stat(join(dir, name)).catch(() => null) })));
  return files.flatMap((f) => (f.info ? [{ name: f.name, size: f.info.size, at: f.info.mtimeMs }] : []));
}

/** Uploads that broke off can leave a part behind. */
async function dropBrokenUploads() {
  const dir = join(root(), "incoming");
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    const info = await stat(join(dir, name)).catch(() => null);
    if (info && Date.now() - info.mtimeMs > KEEP_UNSAVED_MS) await unlink(join(dir, name)).catch(() => undefined);
  }
}

/** Moves a finished upload into the chamber's folder and returns its name there. */
export async function keepVideo(chamberId: string, path: string): Promise<string> {
  const file = await open(path);
  const head = Buffer.alloc(64);
  let size: number;
  let read: number;
  try {
    read = (await file.read(head, 0, 64, 0)).bytesRead;
    size = (await file.stat()).size;
  } finally {
    await file.close();
  }
  await dropBrokenUploads();
  const kind = sniffVideo(head.subarray(0, read));
  if (!kind) throw new BadRequestException("Use an MP4 or WebM video.");
  const used = (await chamberFiles(chamberId)).reduce((sum, f) => sum + f.size, 0);
  if (used + size > MAX_CHAMBER_BYTES) {
    throw new BadRequestException("The videos of this chamber take more than 2 GB together. Delete one, save the setup, then upload again.");
  }
  const name = `${randomUUID()}.${kind}`;
  await mkdir(videoDir(chamberId), { recursive: true });
  await rename(path, join(videoDir(chamberId), name));
  return name;
}

/** Deletes the chamber's videos that the saved setup no longer lists. */
export async function dropUnusedVideos(chamberId: string, used: string[], now = Date.now()) {
  const keep = new Set(used);
  for (const f of await chamberFiles(chamberId)) {
    if (!keep.has(f.name) && now - f.at > KEEP_UNSAVED_MS) await unlink(join(videoDir(chamberId), f.name)).catch(() => undefined);
  }
}
