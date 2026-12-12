import { createHash } from "node:crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";

/**
 * electron-updater generic feed files live on disk (never as DB blobs).
 * Default: apps/api/uploads/desktop-updates — override with DESKTOP_UPDATE_DIR.
 * Served publicly at /updates/desktop/*
 */
export function desktopUpdateRoot(): string {
  const fromEnv = String(process.env.DESKTOP_UPDATE_DIR || "").trim();
  if (fromEnv) return fromEnv;
  return join(process.cwd(), "uploads", "desktop-updates");
}

export function ensureDesktopUpdateRoot(): string {
  const root = desktopUpdateRoot();
  mkdirSync(root, { recursive: true });
  return root;
}

export function feedPublicPrefix(): string {
  return "/updates/desktop";
}

/** Safe basename for installer / yml / blockmap uploads. */
export function safeUpdateFileName(original: string): string {
  const base = basename(String(original || "").replace(/\\/g, "/")).trim();
  if (!base || base === "." || base === "..") {
    throw new Error("Invalid file name");
  }
  if (!/^[A-Za-z0-9._+-]+$/.test(base)) {
    throw new Error(
      `Unsafe file name "${base}" — use letters, digits, . _ + - only`
    );
  }
  return base;
}

/** Stream hash — installers are large; avoid buffering the whole .exe in RAM. */
export async function sha256File(absPath: string): Promise<string> {
  const hash = createHash("sha256");
  const fd = createReadStream(absPath);
  await new Promise<void>((resolve, reject) => {
    fd.on("data", (chunk) => hash.update(chunk));
    fd.on("error", reject);
    fd.on("end", () => resolve());
  });
  return hash.digest("hex");
}

export type FeedStatus = {
  root: string;
  publicPrefix: string;
  hasLatestYml: boolean;
  files: string[];
  latestYmlVersion: string | null;
};

export function readFeedStatus(): FeedStatus {
  const root = ensureDesktopUpdateRoot();
  const files = existsSync(root)
    ? readdirSync(root).filter((f) => !f.startsWith("."))
    : [];
  const ymlPath = join(root, "latest.yml");
  let latestYmlVersion: string | null = null;
  if (existsSync(ymlPath)) {
    try {
      // Strip UTF-8 BOM (Windows PowerShell Set-Content -Encoding UTF8).
      const text = readFileSync(ymlPath, "utf8").replace(/^\uFEFF/, "");
      const m = text.match(/^version:\s*['"]?([^\s'"]+)/m);
      latestYmlVersion = m?.[1] || null;
    } catch {
      latestYmlVersion = null;
    }
  }
  return {
    root,
    publicPrefix: feedPublicPrefix(),
    hasLatestYml: existsSync(ymlPath),
    files,
    latestYmlVersion,
  };
}

/** Rewrite path/url fields in latest.yml to basename-only (generic feed). */
export function normalizeLatestYml(absPath: string): void {
  if (!existsSync(absPath)) return;
  let text = readFileSync(absPath, "utf8").replace(/^\uFEFF/, "");
  text = text.replace(
    /^(\s*(?:path|url):\s*)(?:['"]?)(?:[A-Za-z]:\\|\/)?(?:.*[\\/])?([^'"\s]+)(['"]?)\s*$/gm,
    (_full, prefix: string, name: string, quote: string) =>
      `${prefix}${quote || ""}${basename(name)}${quote || ""}`
  );
  writeFileSync(absPath, text, "utf8");
}
