import { BrowserWindow, session, type Session, type WebContents } from "electron";
import type { PaymentResult } from "../shared/types";
import { allowedInPayment, gatewayUrl, isCallback, readResult } from "./payment-rules";

/** No "persist:" prefix: cookies and storage stay in memory, apart from the app's own session. */
const PARTITION = "clinical-os-payment";

const prefs = (ses: Session) => ({
  session: ses,
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  nodeIntegrationInSubFrames: false,
  webSecurity: true,
  webviewTag: false,
});

let active: { win: BrowserWindow; done: Promise<PaymentResult> } | null = null;

/**
 * Runs the gateway in its own window, without the preload bridge. The API settles
 * the payment on its callback and redirects to `?pay=…&tran=…`; that redirect is
 * read here and handed back, so the public store address need not be reachable.
 */
export function openPayment(owner: BrowserWindow, url: unknown, tranId?: unknown): Promise<PaymentResult> {
  const target = gatewayUrl(url);
  if (!target) return Promise.reject(new Error("The payment page must use https"));
  if (active && !active.win.isDestroyed()) {
    active.win.focus();
    return Promise.resolve({ pay: "busy", tran: "" });
  }
  const expected = typeof tranId === "string" ? tranId : "";
  const ses = session.fromPartition(PARTITION);
  const allow = (permission: string) => permission === "clipboard-sanitized-write";
  ses.setPermissionCheckHandler((_wc, permission) => allow(permission));
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(allow(permission)));
  ses.removeAllListeners("will-download");
  ses.on("will-download", (event) => event.preventDefault());

  const win = new BrowserWindow({
    parent: owner,
    modal: true,
    width: 1000,
    height: 760,
    title: "Clinical OS — Payment",
    autoHideMenuBar: true,
    webPreferences: prefs(ses),
  });
  win.removeMenu();

  const done = new Promise<PaymentResult>((resolve) => {
    const children = new Set<BrowserWindow>();
    let result: PaymentResult = { pay: "closed", tran: expected };
    let finished = false;
    const finish = (next: PaymentResult) => {
      if (finished) return;
      finished = true;
      result = next;
      setImmediate(() => {
        if (!win.isDestroyed()) win.destroy();
      });
    };

    // Only a redirect sent by our callback counts as a result.
    ses.webRequest.onBeforeRedirect({ urls: ["http://*/*", "https://*/*"] }, (details) => {
      if (details.resourceType !== "mainFrame" || !isCallback(details.url)) return;
      const found = readResult(details.redirectURL, expected);
      if (found) finish(found);
    });

    const guard = (wc: WebContents) => {
      const check = (event: { preventDefault(): void }, next: string) => {
        if (finished || !allowedInPayment(next)) event.preventDefault();
      };
      wc.on("will-navigate", check);
      wc.on("will-redirect", (event) => {
        if (event.isMainFrame) check(event, event.url);
      });
      // The title shows the real host, as there is no address bar.
      wc.on("page-title-updated", (event) => event.preventDefault());
      wc.on("did-navigate", (_event, next) => {
        const host = new URL(next).host;
        BrowserWindow.fromWebContents(wc)?.setTitle(`Clinical OS — Payment · ${host}`);
      });
      // Some banks confirm in a popup: it stays in this same isolated session.
      wc.setWindowOpenHandler(({ url: next }) =>
        !next || next === "about:blank" || allowedInPayment(next)
          ? {
              action: "allow",
              overrideBrowserWindowOptions: { parent: win, autoHideMenuBar: true, webPreferences: prefs(ses) },
            }
          : { action: "deny" }
      );
      wc.on("did-create-window", (child) => {
        child.removeMenu();
        children.add(child);
        child.on("closed", () => children.delete(child));
        guard(child.webContents);
      });
    };
    guard(win.webContents);

    const closeWithOwner = () => {
      if (!win.isDestroyed()) win.destroy();
    };
    owner.once("closed", closeWithOwner);

    win.on("closed", () => {
      finished = true;
      owner.removeListener("closed", closeWithOwner);
      ses.webRequest.onBeforeRedirect(null);
      for (const child of children) if (!child.isDestroyed()) child.destroy();
      active = null;
      void ses.clearStorageData().catch(() => undefined);
      if (!owner.isDestroyed()) owner.focus();
      resolve(result);
    });

    win.loadURL(target).catch((err: { code?: string; errno?: number }) => {
      // A redirect or a blocked step aborts the first load without ending the payment.
      if (err?.code === "ERR_ABORTED" || err?.errno === -3) return;
      console.warn("[payment] could not load the gateway", err);
      finish({ pay: "error", tran: expected });
    });
  });

  active = { win, done };
  return done;
}
