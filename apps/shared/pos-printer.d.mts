/** One line of a slip: a dashed rule, a text (centred unless `align`), or a label with its value. */
export type SlipLine =
  | { rule: true; text?: undefined; left?: undefined; right?: undefined }
  | { text: string; align?: "left" | "center" | "right"; bold?: boolean; size?: number; box?: boolean; rule?: undefined; left?: undefined; right?: undefined }
  | { left: string; right: string; bold?: boolean; size?: number; rule?: undefined; text?: undefined };

export type Paper = "58" | "80" | "a4";
export type PrintMethod = "system" | "bluetooth" | "rawbt";
export type PrinterSettings = { paper: Paper; method: PrintMethod; /** Smaller packets, for printers that lose data. */ slow: boolean };

export function isAndroid(): boolean;
export function canBluetooth(): boolean;
export function getPrinter(): PrinterSettings;
export function setPrinter(change: Partial<PrinterSettings>): PrinterSettings;
export function wrapText(text: string, max: number, measure: (t: string) => number): string[];
export function drawSlip(lines: SlipLine[], paper: Paper): Promise<HTMLCanvasElement>;
export function toEscPos(px: ArrayLike<number>, width: number, height: number): Uint8Array;
export function onPrinterChange(l: () => void): () => void;
export function connectedPrinter(): string | null;
export function connectPrinter(opts?: { choose?: boolean }): Promise<string | null>;
export function readyPrinter(): Promise<void>;
export function disconnectPrinter(): void;
export function slipHtml(lines: SlipLine[], paper: Paper, title?: string): string;
export function printHtml(html: string): Promise<void>;
export function printSlip(lines: SlipLine[], title?: string): Promise<void>;
