import { BrowserWindow, dialog, type WebContents } from "electron";

/** How long to look for printers before asking, in ms. */
const LOOK = 4000;
/** More buttons than this do not fit a message box. */
const MOST = 8;

type Found = { deviceId: string; deviceName: string };

/**
 * Lets a page choose a Bluetooth receipt printer. Chrome has its own list for
 * this; Electron has none, and without an answer it picks the first device it finds.
 */
export function installBluetoothChooser(contents: WebContents): void {
  let found: Found[] = [];
  let answer: ((deviceId: string) => void) | null = null;
  let asking = false;

  const ask = async () => {
    const win = BrowserWindow.fromWebContents(contents);
    if (!win || contents.isDestroyed()) {
      asking = false;
      if (!contents.isDestroyed()) answer?.("");
      return;
    }
    // Devices without a name show their address, alone or as "Unknown or Unsupported Device (…)": listed last.
    const named = (d: Found) => (d.deviceName && !/^(([0-9a-f]{2}[:-]){5}|unknown or unsupported device)/i.test(d.deviceName) ? 0 : 1);
    const list = [...found].sort((a, b) => named(a) - named(b)).slice(0, MOST);
    const { response } = await dialog.showMessageBox(win, {
      type: "question",
      title: "Bluetooth printer",
      message: "Which printer do you want to use?",
      detail: "Not in the list? Turn the printer on, keep it near, then search again.",
      buttons: [...list.map((d) => d.deviceName || d.deviceId), "Search again", "Cancel"],
      cancelId: list.length + 1,
      noLink: false,
    });
    if (response === list.length) return void setTimeout(() => void ask(), LOOK);
    asking = false;
    answer?.(list[response]?.deviceId ?? "");
  };

  // Comes again for every device found; the newest callback is the one that counts.
  contents.on("select-bluetooth-device", (event, devices, callback) => {
    event.preventDefault();
    found = devices;
    answer = callback;
    if (asking) return;
    asking = true;
    setTimeout(() => void ask(), LOOK);
  });
}
