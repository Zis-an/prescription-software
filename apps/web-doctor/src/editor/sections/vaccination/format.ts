import type { RxContentV2, VaxItem } from "../../content";
import { dateDmy, note, type PadGroup } from "../shared/padFormat.ts";
import { vaxName } from "./model.ts";

/** "Measles-rubella (MR) 1: given 01/01/2027, batch A12" or "Influenza: due 10/02/2027". */
export function vaxText(it: VaxItem): string {
  const how =
    it.status === "given"
      ? [it.date ? `given ${dateDmy(it.date)}` : "given", it.brand?.trim(), it.batchNo?.trim() && `batch ${it.batchNo.trim()}`].filter(Boolean).join(", ")
      : it.date
        ? `due ${dateDmy(it.date)}`
        : "";
  return how ? `${vaxName(it)}: ${how}` : vaxName(it);
}

export function formatVaccination(c: RxContentV2): PadGroup[] {
  return [{ lines: c.vax.map((it, index) => ({ index, text: vaxText(it), sub: note(it.note) })) }];
}
