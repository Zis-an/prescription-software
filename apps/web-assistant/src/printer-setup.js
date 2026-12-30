import { canBluetooth, connectPrinter, connectedPrinter, disconnectPrinter, getPrinter, isAndroid, onPrinterChange, setPrinter } from "../../shared/pos-printer.mjs";

/** Which printer this desk sends receipts to, and its paper. `say(key)` gives a text in the chosen language. */
export function mountPrinterSetup(el, say) {
  let busy = false;
  let error = "";

  const paint = () => {
    const set = getPrinter();
    const name = connectedPrinter();
    const option = (value, text, on, off) => {
      const o = new Option(text, value, on, on);
      o.disabled = !!off;
      return o;
    };
    const select = (label, options, onPick) => {
      const l = document.createElement("label");
      l.className = "field";
      const s = document.createElement("select");
      s.append(...options);
      s.addEventListener("change", () => {
        error = "";
        onPick(s.value);
        paint();
      });
      l.append(Object.assign(document.createElement("span"), { textContent: label }), s);
      return l;
    };
    const button = (text, onClick) => {
      const b = Object.assign(document.createElement("button"), { type: "button", className: "secondary", textContent: text, disabled: busy });
      b.addEventListener("click", onClick);
      return b;
    };
    const direct = set.method !== "system";
    const parts = [
      select(
        say("prnWith"),
        [
          option("system", say("prnSystem"), set.method === "system"),
          option("bluetooth", say("prnBluetooth"), set.method === "bluetooth", !canBluetooth()),
          ...(isAndroid() || set.method === "rawbt" ? [option("rawbt", "RawBT (Android)", set.method === "rawbt")] : []),
        ],
        // A direct printer takes roll paper only.
        (method) => setPrinter({ method, ...(method !== "system" && set.paper === "a4" ? { paper: "80" } : {}) }),
      ),
      select(
        say("prnPaper"),
        [
          option("80", "80 mm", set.paper === "80"),
          option("58", "58 mm", set.paper === "58"),
          option("a4", say("prnNormal"), set.paper === "a4", direct),
        ],
        (paper) => setPrinter({ paper }),
      ),
    ];
    if (set.method === "bluetooth") {
      parts.push(
        button(busy ? say("prnConnecting") : name ? say("prnAnother") : say("prnConnect"), async () => {
          busy = true;
          error = "";
          paint();
          try {
            await connectPrinter({ choose: !!name });
          } catch (ex) {
            error = ex instanceof Error ? ex.message : String(ex);
          }
          busy = false;
          paint();
        }),
      );
      if (name) parts.push(button(`${say("prnDisconnect")} ${name}`, disconnectPrinter));
      const slow = document.createElement("label");
      const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: set.slow });
      box.addEventListener("change", () => setPrinter({ slow: box.checked }));
      slow.className = "prn-slow";
      slow.append(box, say("prnSlow"));
      parts.push(slow);
    }
    if (error) parts.push(Object.assign(document.createElement("p"), { className: "error", role: "alert", textContent: error }));
    el.replaceChildren(...parts);
  };

  onPrinterChange(paint);
  paint();
  return paint;
}
