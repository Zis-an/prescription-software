/** Longest side kept, in dots: small print on an A4 report stays readable. */
const MAX_SIDE = 2200;

export type Photo = { id: string; blob: Blob; url: string; width: number; height: number };

async function photoOf(source: CanvasImageSource, w: number, h: number, turn = false): Promise<Photo> {
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const [iw, ih] = [Math.round(w * k), Math.round(h * k)];
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = turn ? [ih, iw] : [iw, ih];
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (turn) {
    ctx.translate(ih, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(source, 0, 0, iw, ih);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
  if (!blob) throw new Error("The photo could not be kept. Close other apps and try again.");
  return { id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob), width: canvas.width, height: canvas.height };
}

/** What the camera sees now. */
export function photoFromVideo(v: HTMLVideoElement): Promise<Photo> {
  if (!v.videoWidth) throw new Error("The camera is still starting. Try again in a moment.");
  return photoOf(v, v.videoWidth, v.videoHeight);
}

/** A photo file from the phone or computer, or a photo taken before, turned a quarter to the right when asked. */
export async function photoFromBlob(blob: Blob, turn = false): Promise<Photo> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error("This file is not a photo the browser can read. Use JPEG or PNG.");
    });
    return await photoOf(img, img.naturalWidth, img.naturalHeight, turn);
  } finally {
    URL.revokeObjectURL(url);
  }
}
