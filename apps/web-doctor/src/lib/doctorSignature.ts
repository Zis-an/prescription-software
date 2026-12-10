/** Doctor handwritten signature for Rx pad (this PC; data URL). */

const KEY = "cos.doctor.signature.v1";
const MAX_EDGE = 480;
const JPEG_QUALITY = 0.82;

export type DoctorSignature = {
  dataUrl: string;
  updatedAt: string;
  name?: string;
};

export function loadDoctorSignature(): DoctorSignature | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DoctorSignature>;
    if (!parsed.dataUrl || !String(parsed.dataUrl).startsWith("data:image/")) return null;
    return {
      dataUrl: String(parsed.dataUrl),
      updatedAt: String(parsed.updatedAt || ""),
      name: parsed.name ? String(parsed.name) : undefined,
    };
  } catch {
    return null;
  }
}

export function clearDoctorSignature(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function saveDoctorSignature(dataUrl: string, name?: string): DoctorSignature {
  const next: DoctorSignature = {
    dataUrl,
    updatedAt: new Date().toISOString(),
    name: name || undefined,
  };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

/** Resize + JPEG-compress a File into a data URL safe for localStorage / print. */
export function fileToSignatureDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Choose a PNG or JPG signature image"));
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      reject(new Error("Signature image must be under 6 MB"));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read signature file"));
    reader.onload = () => {
      const src = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable"));
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL("image/jpeg", JPEG_QUALITY));
        } catch (ex) {
          reject(ex instanceof Error ? ex : new Error("Could not encode signature"));
        }
      };
      img.onerror = () => reject(new Error("Invalid signature image"));
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
