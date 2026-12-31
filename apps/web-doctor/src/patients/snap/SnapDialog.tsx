import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Modal } from "../../editor/visit/Modal";
import { shortDate } from "../../editor/visit/pastVisit";
import { useDialog } from "../../lib/dialog";
import { cameraProblem, noCamera } from "../../scan/camera";
import { KIND_LABELS, MAX_FILE_BYTES, uploadAttachment, type Attachment, type AttachmentKind } from "../attachments";
import { pdfOf } from "./pdf";
import { photoFromBlob, photoFromVideo, type Photo } from "./photo";
import "./snap.css";

const INSTEAD = "choose photos";
const MAX_PAGES = 30;
const why = (e: unknown, or: string) => (e instanceof Error && e.message ? e.message : or);

/** Photographs a paper report page by page and keeps it with the patient, as one PDF or as photos. */
export function SnapDialog({ patientId, kind: firstKind, onSaved, onClose }: { patientId: string; kind: AttachmentKind; onSaved: (a: Attachment) => void; onClose: () => void }) {
  const { confirm } = useDialog();
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState<"starting" | "on" | "off">("starting");
  const [problem, setProblem] = useState("");
  const [back, setBack] = useState(true);
  const [cameras, setCameras] = useState(1);
  const [pages, setPages] = useState<Photo[]>([]);
  /** The page the next photo replaces. */
  const [retake, setRetake] = useState<string | null>(null);
  const [kind, setKind] = useState(firstKind);
  const [title, setTitle] = useState("");
  const [apart, setApart] = useState(false);
  /** Pages already saved on their own, when an error stopped the rest: numbering goes on from here. */
  const kept = useRef(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    const none = noCamera(INSTEAD);
    if (none) {
      setCamera("off");
      setProblem(none);
      return;
    }
    setCamera("starting");
    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: back ? "environment" : "user" }, width: { ideal: 2560 }, height: { ideal: 1440 } } })
      .then(async (s) => {
        stream = s;
        if (stopped || !video.current) return s.getTracks().forEach((t) => t.stop());
        video.current.srcObject = s;
        await video.current.play().catch(() => undefined);
        if (stopped) return;
        setCamera("on");
        const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!stopped) setCameras(all.filter((d) => d.kind === "videoinput").length);
      })
      .catch((e) => {
        if (stopped) return;
        setCamera("off");
        setProblem(cameraProblem(e, INSTEAD));
      });
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [back]);

  // The pictures shown are kept in memory until the dialog closes.
  const shown = useRef<Photo[]>([]);
  shown.current = pages;
  useEffect(() => () => shown.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  /** Puts new photos in place of page `at`, or at the end. */
  const put = (photos: Photo[], at: string | null) =>
    setPages((old) => {
      const i = old.findIndex((p) => p.id === at);
      if (i < 0) return [...old, ...photos].slice(0, MAX_PAGES);
      URL.revokeObjectURL(old[i].url);
      return [...old.slice(0, i), ...photos, ...old.slice(i + 1)].slice(0, MAX_PAGES);
    });

  const run = async (what: string, job: () => Promise<void>, or: string) => {
    if (busy) return;
    setBusy(what);
    setError("");
    try {
      await job();
    } catch (e) {
      setError(why(e, or));
    }
    setBusy("");
  };

  const take = () =>
    run(
      "photo",
      async () => {
        put([await photoFromVideo(video.current!)], retake);
        setRetake(null);
      },
      "Could not take the photo",
    );
  const choose = (files: File[]) =>
    run(
      "photo",
      async () => {
        for (const [i, f] of files.entries()) {
          put([await photoFromBlob(f)], i === 0 ? retake : null);
          if (i === 0) setRetake(null);
        }
      },
      "Could not read this photo",
    );
  const rotate = (p: Photo) => run("photo", async () => put([await photoFromBlob(p.blob, true)], p.id), "Could not turn the photo");
  const move = (i: number, by: number) =>
    setPages((old) => {
      const next = [...old];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  const remove = (p: Photo) => {
    URL.revokeObjectURL(p.url);
    setPages((old) => old.filter((x) => x !== p));
    if (retake === p.id) setRetake(null);
  };

  const close = useCallback(async () => {
    const n = shown.current.length;
    if (!n || (await confirm(`${n === 1 ? "The photo is" : `The ${n} photos are`} not saved yet. Close and lose ${n === 1 ? "it" : "them"}?`, { title: "Close without saving", confirmText: "Close", danger: true, focusCancel: true }))) onClose();
  }, [confirm, onClose]);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!pages.length) return;
    void run(
      "save",
      async () => {
        const name = title.trim() || `${KIND_LABELS[kind]} ${shortDate(new Date().toISOString())}`;
        const send = async (body: Blob | Uint8Array<ArrayBuffer>, ext: "pdf" | "jpg", label: string) => {
          const f = new File([body], `${label}.${ext}`, { type: ext === "pdf" ? "application/pdf" : "image/jpeg" });
          if (f.size > MAX_FILE_BYTES) throw new Error("Together the photos are larger than 20 MB. Save them as separate photos, or in two parts.");
          onSaved(await uploadAttachment(patientId, f, kind, label));
        };
        if (pages.length === 1 && !kept.current) await send(pages[0].blob, "jpg", name);
        else if (!apart && !kept.current) {
          const jpegs = await Promise.all(pages.map(async (p) => ({ jpeg: new Uint8Array(await p.blob.arrayBuffer()), width: p.width, height: p.height })));
          await send(pdfOf(jpegs), "pdf", name);
        } else {
          // What is saved leaves the list, so trying again after an error does not save it twice.
          for (const p of pages) {
            await send(p.blob, "jpg", `${name}, page ${kept.current + 1}`);
            kept.current++;
            remove(p);
          }
        }
        onClose();
      },
      "Could not save. The photos are still here; try again.",
    );
  };

  const full = pages.length >= MAX_PAGES && !retake;
  const retaking = pages.findIndex((p) => p.id === retake);
  return (
    <Modal
      title="Snap a report"
      wide
      dismissable={!pages.length && !busy}
      onClose={() => void close()}
      footer={
        <>
          <button type="button" className="btn btn-secondary" disabled={busy === "save"} onClick={() => void close()}>
            Cancel
          </button>
          <button type="submit" form="snap-form" className="btn" disabled={!pages.length || !!busy}>
            {busy === "save" ? "Saving…" : pages.length > 1 ? `Save ${pages.length} pages` : "Save"}
          </button>
        </>
      }
    >
      <form id="snap-form" className="snap" onSubmit={save}>
        {camera === "off" ? (
          <p className="snap-off">{problem}</p>
        ) : (
          <div className="snap-view">
            <video ref={video} muted playsInline aria-label="Camera" />
            {camera === "starting" && <p>Starting the camera…</p>}
          </div>
        )}
        <div className="snap-bar">
          {camera !== "off" && (
            <button type="button" className="btn" disabled={camera !== "on" || !!busy || full} onClick={() => void take()}>
              {retaking >= 0 ? `Retake page ${retaking + 1}` : pages.length ? "Take next page" : "Take photo"}
            </button>
          )}
          <button type="button" className="btn btn-secondary" disabled={!!busy || full} onClick={() => file.current?.click()}>
            Choose photos
          </button>
          {retaking >= 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => setRetake(null)}>
              Keep the old one
            </button>
          )}
          {cameras > 1 && camera !== "off" && (
            <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setBack(!back)}>
              Other camera
            </button>
          )}
          <input
            ref={file}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              void choose(files);
            }}
          />
        </div>
        {full && <p className="pt-muted">That is {MAX_PAGES} pages, the most in one go. Save these first.</p>}

        {pages.length > 0 && (
          <ol className="snap-pages" aria-label="Pages">
            {pages.map((p, i) => (
              <li key={p.id} className={p.id === retake ? "is-retake" : ""}>
                <img src={p.url} alt={`Page ${i + 1}`} />
                <span>Page {i + 1}</span>
                <div>
                  <button type="button" disabled={!!busy || i === 0} aria-label={`Move page ${i + 1} earlier`} title="Earlier" onClick={() => move(i, -1)}>
                    ←
                  </button>
                  <button type="button" disabled={!!busy || i === pages.length - 1} aria-label={`Move page ${i + 1} later`} title="Later" onClick={() => move(i, 1)}>
                    →
                  </button>
                  <button type="button" disabled={!!busy} aria-label={`Turn page ${i + 1}`} title="Turn" onClick={() => void rotate(p)}>
                    ↻
                  </button>
                  <button type="button" disabled={!!busy} aria-label={`Delete page ${i + 1}`} title="Delete" onClick={() => remove(p)}>
                    ×
                  </button>
                </div>
                <button type="button" className="pt-link" disabled={!!busy} aria-pressed={p.id === retake} onClick={() => setRetake(p.id === retake ? null : p.id)}>
                  Retake
                </button>
              </li>
            ))}
          </ol>
        )}

        <div className="snap-fields">
          <label>
            Kind
            <select className="pt-select" value={kind} onChange={(e) => setKind(e.target.value as AttachmentKind)}>
              {Object.entries(KIND_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Title
            <input className="pt-select" maxLength={120} value={title} placeholder="e.g. CBC, Popular Diagnostic" onChange={(e) => setTitle(e.target.value)} />
          </label>
        </div>
        {pages.length > 1 && (
          <label className="snap-apart">
            <input type="checkbox" checked={apart} onChange={(e) => setApart(e.target.checked)} />
            Save each page as its own photo, not as one PDF
          </label>
        )}
        {error && (
          <p className="pt-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
