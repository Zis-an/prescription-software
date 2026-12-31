export type BirthPrecision = "exact" | "day" | "month" | "year";
export type Birth = { birthDate: string; birthPrecision: BirthPrecision };
/** What a patient record says about age. */
export type Aged = { ageYears?: number | string | null; birthDate?: string | null; birthPrecision?: string | null };

export function todayBd(now?: number): string;
export function parseAge(text: string, today?: string): Birth | null;
export function ageParts(birthDate: string, on?: string): { y: number; m: number; d: number };
export function ageYearsOf(p: Aged | null | undefined, on?: string): number | null;
export function ageText(p: Aged | null | undefined, on?: string, style?: "en" | "long"): string;
export function ageInput(p: Aged | null | undefined, on?: string): string;
