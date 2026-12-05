import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export type BmdcVerifyMode = "demo" | "format" | "external";

export interface BmdcVerifyResult {
  ok: boolean;
  normalized?: string;
  mode: BmdcVerifyMode;
  reason?: string;
  externalChecked?: boolean;
}

/**
 * BMDC verification.
 * - demo: any non-empty value that loosely matches (seed A-54321 works)
 * - format: Bangladesh-style registration pattern (letter(s)-digits)
 * - external: POST to BMDC_VERIFY_URL when you have a partner API (falls back to format if unset)
 */
@Injectable()
export class BmdcService {
  private readonly log = new Logger(BmdcService.name);

  constructor(private readonly config: ConfigService) {}

  mode(): BmdcVerifyMode {
    const m = (this.config.get<string>("BMDC_VERIFY_MODE") || "format").toLowerCase();
    if (m === "demo" || m === "external") return m;
    return "format";
  }

  normalize(raw: string): string {
    return String(raw || "")
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "")
      .replace(/[_./]/g, "-");
  }

  /** Common BMDC patterns: A-54321, A54321, Temporary-1234, etc. */
  isValidFormat(normalized: string): boolean {
    if (!normalized) return false;
    // Letter prefix + optional separator + 4–8 digits
    if (/^[A-Z]{1,3}-?\d{4,8}$/.test(normalized)) return true;
    // Temporary / Provisional style
    if (/^(TEMP|TMP|PROV|TEMPORARY)-?\d{3,8}$/.test(normalized)) return true;
    return false;
  }

  async verify(raw: string, expectedOnFile?: string | null): Promise<BmdcVerifyResult> {
    const mode = this.mode();
    const normalized = this.normalize(raw);

    if (!normalized) {
      return { ok: false, mode, reason: "BMDC number required" };
    }

    if (expectedOnFile) {
      const onFile = this.normalize(expectedOnFile);
      if (onFile && onFile !== normalized) {
        return {
          ok: false,
          mode,
          normalized,
          reason: "BMDC does not match the number on file for this doctor",
        };
      }
    }

    if (mode === "demo") {
      return { ok: normalized.length >= 4, normalized, mode, reason: normalized.length >= 4 ? undefined : "Too short" };
    }

    if (!this.isValidFormat(normalized)) {
      return {
        ok: false,
        mode,
        normalized,
        reason: "BMDC format invalid — expected like A-54321",
      };
    }

    if (mode === "external") {
      const url = this.config.get<string>("BMDC_VERIFY_URL");
      if (!url) {
        this.log.warn("BMDC_VERIFY_MODE=external but BMDC_VERIFY_URL unset — format-only");
        return { ok: true, normalized, mode, externalChecked: false };
      }
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bmdcNumber: normalized }),
        });
        const json = (await res.json().catch(() => ({}))) as { valid?: boolean; message?: string };
        if (!res.ok || json.valid === false) {
          return {
            ok: false,
            normalized,
            mode,
            externalChecked: true,
            reason: json.message || `BMDC registry rejected (${res.status})`,
          };
        }
        return { ok: true, normalized, mode, externalChecked: true };
      } catch (err) {
        return {
          ok: false,
          normalized,
          mode,
          externalChecked: true,
          reason: err instanceof Error ? err.message : "BMDC registry unreachable",
        };
      }
    }

    return { ok: true, normalized, mode };
  }

  status() {
    return {
      mode: this.mode(),
      externalUrlConfigured: Boolean(this.config.get("BMDC_VERIFY_URL")),
    };
  }
}
