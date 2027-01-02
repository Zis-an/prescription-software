/** Pure URL rules for the isolated payment window. */
import type { PaymentResult } from "../shared/types";

const RESULTS = ["success", "fail", "cancel", "review"];

function parse(raw: unknown): URL | null {
  if (typeof raw !== "string") return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/** The gateway page to open: https only, without credentials in the address. */
export function gatewayUrl(raw: unknown): string | null {
  const u = parse(raw);
  return u && u.protocol === "https:" && !u.username && !u.password ? u.href : null;
}

export function isGatewayHost(raw: string): boolean {
  const u = parse(raw);
  return !!u && (u.hostname === "sslcommerz.com" || u.hostname.endsWith(".sslcommerz.com"));
}

/** Where the gateway sends the customer back to our API. */
export function isCallback(raw: string): boolean {
  const u = parse(raw);
  return !!u && /^https?:$/.test(u.protocol) && /\/billing\/sslcommerz\/(success|fail|cancel)\/?$/.test(u.pathname);
}

/**
 * Pages the payment window may show. Plain http is only for the API callback:
 * its address comes from the server's PUBLIC_API_URL and defaults to http.
 */
export function allowedInPayment(raw: string): boolean {
  const u = parse(raw);
  return !!u && (u.protocol === "https:" || isCallback(raw));
}

/** Reads `?pay=…&tran=…` from the API's redirect. Another transaction's result is ignored. */
export function readResult(raw: string, tranId?: string): PaymentResult | null {
  const u = parse(raw);
  if (!u || !/^https?:$/.test(u.protocol)) return null;
  const pay = u.searchParams.get("pay") || "";
  const tran = u.searchParams.get("tran") || "";
  if (!RESULTS.includes(pay) || !tran) return null;
  if (tranId && tran !== tranId && !(tran === "unknown" && pay === "fail")) return null;
  return { pay: pay as PaymentResult["pay"], tran };
}
