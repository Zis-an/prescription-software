/** Doctors whose setup opened since the app was loaded: it opens by itself once, so they can still look around. */
const shown = new Set<string>();

export const markShown = (doctorId: string) => void shown.add(doctorId);
export const wasShown = (doctorId: string) => shown.has(doctorId);
