/**
 * Windows-native one-shot dictation via System.Speech (offline-capable).
 * Electron's Chromium Web Speech API usually fails with "network" because
 * Google cloud STT is a Chrome-only service — not available in Electron.
 *
 * Always spawn PowerShell by absolute path. Dev shells / Cursor-launched
 * Electron often have a stripped PATH, so bare `powershell.exe` → ENOENT.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type DictateOnceResult = {
  ok: boolean;
  transcript: string;
  error?: string;
  engine: "windows-sapi" | "chrome-web-speech" | "edge-web-speech" | string;
};

function resolvePowershellExe(): string {
  const root = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows";
  const candidates = [
    path.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    path.join(root, "SysWOW64", "WindowsPowerShell", "v1.0", "powershell.exe"),
    "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      /* ignore */
    }
  }
  return candidates[0];
}

function childEnv(): NodeJS.ProcessEnv {
  const root = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows";
  const system32 = path.join(root, "System32");
  const psHome = path.join(system32, "WindowsPowerShell", "v1.0");
  const prev = process.env.Path || process.env.PATH || "";
  const Path = [system32, psHome, prev].filter(Boolean).join(";");
  return { ...process.env, Path, PATH: Path, SystemRoot: root };
}

function psScript(seconds: number, preferBn: boolean): string {
  // Prefer en-US; optionally try bn-BD culture if Windows language pack exists.
  return `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$seconds = ${Math.max(4, Math.min(20, Math.floor(seconds)))}
$preferBn = $${preferBn ? "true" : "false"}
$engine = $null
$cultures = @()
if ($preferBn) { $cultures += 'bn-BD'; $cultures += 'bn-IN' }
$cultures += 'en-US'; $cultures += 'en-GB'
foreach ($c in $cultures) {
  try {
    $ci = [System.Globalization.CultureInfo]::GetCultureInfo($c)
    $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($ci)
    break
  } catch { $engine = $null }
}
if (-not $engine) {
  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
}
try {
  $engine.SetInputToDefaultAudioDevice()
} catch {
  Write-Output '__ERR__NO_MIC__'
  exit 0
}
$grammar = New-Object System.Speech.Recognition.DictationGrammar
$engine.LoadGrammar($grammar)
$engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(4)
$engine.BabbleTimeout = [TimeSpan]::FromSeconds(2)
$engine.EndSilenceTimeout = [TimeSpan]::FromSeconds(1.25)
try {
  $result = $engine.Recognize([TimeSpan]::FromSeconds($seconds))
  if ($result -and $result.Text) { Write-Output $result.Text }
  else { Write-Output '__ERR__NO_SPEECH__' }
} catch {
  Write-Output ('__ERR__' + $_.Exception.Message)
} finally {
  $engine.Dispose()
}
`.trim();
}

export function dictateOnceWindows(opts?: {
  lang?: string;
  seconds?: number;
}): Promise<DictateOnceResult> {
  if (process.platform !== "win32") {
    return Promise.resolve({
      ok: false,
      transcript: "",
      engine: "windows-sapi",
      error: "Windows speech engine is only available on Windows",
    });
  }

  const seconds = opts?.seconds ?? 10;
  const preferBn = String(opts?.lang || "").toLowerCase().startsWith("bn");
  const scriptBody = psScript(seconds, preferBn);
  const psExe = resolvePowershellExe();

  if (!fs.existsSync(psExe)) {
    return Promise.resolve({
      ok: false,
      transcript: "",
      engine: "windows-sapi",
      error: `Windows PowerShell not found at ${psExe}`,
    });
  }

  // Write a temp .ps1 so we never depend on fragile -Command quoting / PATH lookup.
  const scriptPath = path.join(
    os.tmpdir(),
    `clinical-os-dictate-${process.pid}-${Date.now()}.ps1`
  );
  try {
    fs.writeFileSync(scriptPath, scriptBody, "utf8");
  } catch (err) {
    return Promise.resolve({
      ok: false,
      transcript: "",
      engine: "windows-sapi",
      error: err instanceof Error ? err.message : "Could not write dictation script",
    });
  }

  return new Promise((resolve) => {
    const cleanup = () => {
      try {
        fs.unlinkSync(scriptPath);
      } catch {
        /* ignore */
      }
    };

    const child = spawn(
      psExe,
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
      { windowsHide: true, env: childEnv() }
    );
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    }, (seconds + 8) * 1000);

    child.stdout.on("data", (buf) => {
      stdout += String(buf);
    });
    child.stderr.on("data", (buf) => {
      stderr += String(buf);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      cleanup();
      const msg = err.message || "Failed to start Windows speech";
      resolve({
        ok: false,
        transcript: "",
        engine: "windows-sapi",
        error: /ENOENT/i.test(msg)
          ? `Windows speech launcher missing (${psExe}). Reinstall PowerShell or check SystemRoot.`
          : msg,
      });
    });
    child.on("close", () => {
      clearTimeout(timer);
      cleanup();
      const text = stdout.trim();
      if (!text || text.startsWith("__ERR__")) {
        const code = text.replace(/^__ERR__/, "") || stderr.trim() || "NO_SPEECH";
        let error = "No speech heard — click Mic and speak again";
        if (code.includes("NO_MIC")) {
          error =
            "Microphone unavailable — allow mic for Electron/Clinical OS in Windows Privacy";
        } else if (code !== "NO_SPEECH") {
          error = `Windows speech failed: ${code.slice(0, 160)}`;
        }
        resolve({ ok: false, transcript: "", engine: "windows-sapi", error });
        return;
      }
      resolve({ ok: true, transcript: text, engine: "windows-sapi" });
    });
  });
}
