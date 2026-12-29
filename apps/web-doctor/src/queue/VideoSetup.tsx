import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useToast } from "../lib/toast";
import { uploadVideo } from "./api";
import { youtubeId } from "./rules";
import { Grip, Row, Switch } from "./setupParts";
import { MAX_VIDEOS, type QueueSetup, type ScreenVideo } from "./types";

const MAX_MB = 300;
const newId = () => crypto.randomUUID?.() ?? `v${Date.now()}${Math.floor(Math.random() * 1000)}`;

/** Whether this browser can show the file, so a video no TV can play is not uploaded. */
function playable(file: File): Promise<boolean> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    const done = (ok: boolean) => {
      window.clearTimeout(t);
      v.onloadeddata = v.onerror = null;
      v.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    const t = window.setTimeout(() => done(false), 15_000);
    v.onloadeddata = () => done(v.videoWidth > 0);
    v.onerror = () => done(false);
    v.muted = true;
    v.preload = "auto";
    v.src = url;
  });
}

/** The videos under the doctor's name: uploaded files and YouTube links, in playing order. */
export function VideoSetup({
  chamberId,
  videos,
  video,
  srcOf,
  bad,
  onVideos,
  onVideo,
  onPlay,
}: {
  chamberId: string;
  videos: ScreenVideo[];
  video: QueueSetup["video"];
  srcOf: (file: string) => string;
  /** Videos the preview could not play. */
  bad: ReadonlySet<string>;
  onVideos: (f: (v: ScreenVideo[]) => ScreenVideo[]) => void;
  onVideo: (p: Partial<QueueSetup["video"]>) => void;
  /** Shows a video in the preview. */
  onPlay: (id: string) => void;
}) {
  const { toast } = useToast();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const file = useRef<HTMLInputElement>(null);
  const sending = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<{ name: string; percent: number } | null>(null);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState("");
  useEffect(() => () => sending.current?.abort(), []);

  const add = (v: Pick<ScreenVideo, "kind" | "src" | "title">) => {
    const id = newId();
    onVideos((all) => [...all, { ...v, id, on: true }]);
    onPlay(id);
  };

  const upload = async (f?: File) => {
    if (!f || progress) return;
    if (f.size > MAX_MB * 1024 * 1024) return toast(`This video is larger than ${MAX_MB} MB. Use a shorter or smaller one.`, "err");
    const stop = new AbortController();
    sending.current = stop;
    setProgress({ name: f.name, percent: 0 });
    try {
      if (!(await playable(f))) throw new Error("This video cannot play in a browser. Save it as MP4 (H.264) and try again.");
      const src = await uploadVideo(chamberId, f, (percent) => setProgress({ name: f.name, percent }), stop.signal);
      add({ kind: "file", src, title: f.name.replace(/\.[^.]+$/, "").slice(0, 120) });
      toast("Video uploaded. Save the setup to show it on the screen.", "ok");
    } catch (e) {
      if (!stop.signal.aborted) toast(e instanceof Error ? e.message : "Could not upload the video", "err");
    } finally {
      if (sending.current === stop) sending.current = null;
      setProgress(null);
    }
  };

  const addLink = (e: FormEvent) => {
    e.preventDefault();
    const id = youtubeId(link);
    if (!id) return setLinkError("Paste the link of one YouTube video, e.g. https://youtu.be/…");
    if (videos.some((v) => v.kind === "youtube" && v.src === id)) return setLinkError("This video is already in the list.");
    setLink("");
    setLinkError("");
    add({ kind: "youtube", src: id, title: "" });
  };

  const full = videos.length >= MAX_VIDEOS;
  return (
    <section
      className="q-card qs-card"
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        if (!full) void upload(e.dataTransfer.files[0]);
      }}
    >
      <h2>
        Videos <span className="q-muted">{videos.length ? `${videos.length} of ${MAX_VIDEOS}` : ""}</span>
      </h2>
      <p className="q-muted">Health tips, notices or adverts. They play under the doctor's name, one after another, and start again without stopping. With no videos the full doctor card is shown.</p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (!over || active.id === over.id) return;
          onVideos((s) => arrayMove(s, s.findIndex((x) => x.id === active.id), s.findIndex((x) => x.id === over.id)));
        }}
      >
        <SortableContext items={videos.map((v) => v.id)} strategy={verticalListSortingStrategy}>
          <ul className="qs-slides">
            {videos.map((v, i) => (
              <VideoRow
                key={v.id}
                video={v}
                n={i + 1}
                srcOf={srcOf}
                bad={bad.has(v.id)}
                onPlay={() => onPlay(v.id)}
                onChange={(p) => onVideos((all) => all.map((x) => (x.id === v.id ? { ...x, ...p } : x)))}
                onRemove={() => onVideos((all) => all.filter((x) => x.id !== v.id))}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      {progress ? (
        <div className="qs-upload" role="status">
          <span>
            Uploading {progress.name} · {progress.percent}%
          </span>
          <progress max={100} value={progress.percent} aria-label="Upload" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => sending.current?.abort()}>
            Cancel
          </button>
        </div>
      ) : (
        !full && (
          <div className="qs-add-video">
            <button type="button" className="btn btn-secondary" onClick={() => file.current?.click()}>
              + Upload video
            </button>
            <form onSubmit={addLink}>
              <input
                className="q-input"
                value={link}
                placeholder="or paste a YouTube link"
                aria-label="YouTube link"
                aria-invalid={!!linkError}
                onChange={(e) => {
                  setLink(e.target.value);
                  setLinkError("");
                }}
              />
              <button type="submit" className="btn btn-secondary" disabled={!link.trim()}>
                Add
              </button>
            </form>
          </div>
        )
      )}
      <input
        ref={file}
        type="file"
        hidden
        accept="video/mp4,video/webm,.mp4,.webm"
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {linkError && (
        <p className="q-error" role="alert">
          {linkError}
        </p>
      )}
      <p className="q-muted">MP4 or WebM, up to {MAX_MB} MB each. YouTube videos need internet and may show YouTube's own adverts; uploaded ones never do.</p>
      {!window.location.protocol.startsWith("http") && videos.some((v) => v.kind === "youtube") && (
        <p className="qs-warn">YouTube videos do not play in the desktop app's own window. Open the screen in a browser, or upload the video.</p>
      )}
      {videos.length > 0 && (
        <>
          <Switch label="Play the sound" hint="Always muted while a patient is called" on={video.sound} onChange={(sound) => onVideo({ sound })} />
          {video.sound && (
            <Row label="Volume">
              <span className="qs-volume">
                <input type="range" min={5} max={100} step={5} value={video.volume} aria-label="Volume" onChange={(e) => onVideo({ volume: Number(e.target.value) })} />
                <output>{video.volume}%</output>
              </span>
            </Row>
          )}
        </>
      )}
    </section>
  );
}

function VideoRow({
  video,
  n,
  srcOf,
  bad,
  onPlay,
  onChange,
  onRemove,
}: {
  video: ScreenVideo;
  n: number;
  srcOf: (file: string) => string;
  bad: boolean;
  onPlay: () => void;
  onChange: (p: Partial<ScreenVideo>) => void;
  onRemove: () => void;
}) {
  const s = useSortable({ id: video.id });
  return (
    <li ref={s.setNodeRef} className={`qs-slide${video.on ? "" : " is-off"}`} style={{ transform: CSS.Translate.toString(s.transform), transition: s.transition, zIndex: s.isDragging ? 2 : undefined }}>
      <button type="button" className="q-grip" ref={s.setActivatorNodeRef} {...s.attributes} {...s.listeners} aria-label={`Move video ${n}`}>
        <Grip />
      </button>
      <button type="button" className="qs-image qs-thumb" disabled={!video.on} aria-label={`Play video ${n} in the preview`} title="Play in the preview" onClick={onPlay}>
        {video.kind === "youtube" ? <img src={`https://i.ytimg.com/vi/${video.src}/mqdefault.jpg`} alt="" loading="lazy" /> : <video src={`${srcOf(video.src)}#t=1`} muted playsInline preload="metadata" />}
        <span aria-hidden="true">▶</span>
      </button>
      <div className="qs-words">
        <input className="q-input" maxLength={120} value={video.title} placeholder={video.kind === "youtube" ? "Name, e.g. Dengue prevention" : "Name"} aria-label={`Name of video ${n}`} onChange={(e) => onChange({ title: e.target.value })} />
        {bad && <p className="q-error">{video.kind === "youtube" ? "This video did not play here. Its owner may not allow it on other pages, or there is no internet." : "This video did not play here."} The screen passes over it.</p>}
        <div className="qs-slide-foot">
          <label>
            <input type="checkbox" checked={video.on} onChange={(e) => onChange({ on: e.target.checked })} /> Show
          </label>
          <span className="q-muted">{video.kind === "youtube" ? "YouTube" : "Uploaded"}</span>
          <button type="button" className="btn btn-ghost btn-sm qs-del" onClick={onRemove}>
            Delete video
          </button>
        </div>
      </div>
    </li>
  );
}
