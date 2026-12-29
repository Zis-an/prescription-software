import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ScreenVideo } from "./types";

/**
 * Plays the screen's videos one after another, without end and without anyone
 * there to help: a video that fails or stands still is passed over, and a
 * paused one is started again. Browsers start a video by itself only when it
 * is muted, so sound comes on after the first press on the page.
 */

const CHECK_MS = 5_000;
/** Standing still this long means stuck. YouTube gets longer: it may show an advert first. */
const STUCK_MS = { file: 30_000, youtube: 75_000 };

type Playing = {
  src: string;
  /** The only video: starts again from the beginning. */
  loop: boolean;
  audible: boolean;
  /** 0–100 */
  volume: number;
  onPlaying: () => void;
  onEnd: () => void;
  onFail: () => void;
};

export function VideoLoop({
  videos,
  srcOf,
  audible,
  volume,
  play,
  onProblem,
}: {
  videos: ScreenVideo[];
  /** The address of an uploaded video. */
  srcOf: (file: string) => string;
  audible: boolean;
  volume: number;
  /** Jumps to this video; a new object jumps again. */
  play?: { id: string } | null;
  /** Told when a video cannot play here (true), and when it plays after all (false). */
  onProblem?: (id: string, bad: boolean) => void;
}) {
  const [turn, setTurn] = useState({ id: videos[0]?.id ?? "", n: 0 });
  const failures = useRef(0);
  const retry = useRef(0);
  useEffect(() => () => window.clearTimeout(retry.current), []);
  useEffect(() => {
    if (!play) return;
    window.clearTimeout(retry.current);
    setTurn((t) => ({ id: play.id, n: t.n + 1 }));
  }, [play]);

  const at = Math.max(0, videos.findIndex((v) => v.id === turn.id));
  const now = videos[at];
  if (!now) return null;

  const next = () => {
    window.clearTimeout(retry.current);
    setTurn((t) => ({ id: videos[(at + 1) % videos.length].id, n: t.n + 1 }));
  };
  const Player = now.kind === "youtube" ? YouTubePlayer : FilePlayer;
  return (
    <div className="scr-video">
      <Player
        key={`${now.id}:${now.src}:${turn.n}`}
        src={now.kind === "file" ? srcOf(now.src) : now.src}
        loop={videos.length === 1}
        audible={audible}
        volume={volume}
        onPlaying={() => {
          failures.current = 0;
          onProblem?.(now.id, false);
        }}
        onEnd={next}
        onFail={() => {
          failures.current += 1;
          onProblem?.(now.id, true);
          window.clearTimeout(retry.current);
          // None of them plays (no connection): keep trying, but calmly.
          retry.current = window.setTimeout(next, failures.current >= videos.length ? 15_000 : 1_000);
        }}
      />
    </div>
  );
}

/** Always the newest props, for listeners set up once. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** Every few seconds: starts a paused player again, and gives up on one that stands still. */
function watch(stuckMs: number, position: () => number, resume: () => void, giveUp: () => void) {
  let last = -1;
  let still = 0;
  const t = window.setInterval(() => {
    // Browsers hold videos back in a hidden tab.
    if (document.hidden) {
      still = 0;
      return;
    }
    const at = position();
    still = at === last ? still + CHECK_MS : 0;
    last = at;
    if (still >= stuckMs) {
      window.clearInterval(t);
      giveUp();
    } else if (still) resume();
  }, CHECK_MS);
  return () => window.clearInterval(t);
}

function FilePlayer(props: Playing) {
  const { src, loop, audible, volume } = props;
  const video = useRef<HTMLVideoElement>(null);
  const latest = useLatest(props);

  // Plays, without sound when the browser does not allow it yet.
  const start = () => {
    const v = video.current;
    if (!v || !v.paused || v.ended) return;
    v.play().catch((e: unknown) => {
      if (e instanceof DOMException && e.name === "NotAllowedError" && !v.muted) {
        v.muted = true;
        void v.play().catch(() => undefined);
      }
    });
  };

  useLayoutEffect(() => {
    const v = video.current!;
    v.volume = volume / 100;
    v.muted = !audible;
    start();
  }, [audible, volume]);

  useEffect(() => {
    const v = video.current!;
    v.src = src;
    start();
    const stop = watch(STUCK_MS.file, () => v.currentTime, start, () => latest.current.onFail());
    return () => {
      stop();
      // Frees the connection at once.
      v.removeAttribute("src");
      v.load();
    };
  }, [src]);

  return <video ref={video} loop={loop} playsInline preload="auto" disablePictureInPicture onPlaying={props.onPlaying} onEnded={props.onEnd} onError={(e) => e.currentTarget.getAttribute("src") && props.onFail()} />;
}

type YTPlayer = {
  playVideo(): void;
  seekTo(s: number, ahead: boolean): void;
  mute(): void;
  unMute(): void;
  setVolume(v: number): void;
  getCurrentTime(): number;
  destroy(): void;
};
type YTApi = { Player: new (el: HTMLElement, options: Record<string, unknown>) => YTPlayer };
type YTWindow = Window & { YT?: Partial<YTApi>; onYouTubeIframeAPIReady?: () => void };

let api: Promise<YTApi> | null = null;

/** YouTube's own player script, loaded only when a YouTube video is due. */
function loadYouTube(): Promise<YTApi> {
  const w = window as YTWindow;
  if (w.YT?.Player) return Promise.resolve(w.YT as YTApi);
  api ??= new Promise<YTApi>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      window.clearTimeout(t);
      script.remove();
      api = null;
      reject(new Error("YouTube could not be reached"));
    };
    const t = window.setTimeout(fail, 20_000);
    w.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(t);
      resolve(w.YT as YTApi);
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = fail;
    document.head.append(script);
  });
  return api;
}

function YouTubePlayer(props: Playing) {
  const { src, audible, volume } = props;
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const latest = useLatest(props);

  const sound = () => {
    const p = player.current;
    if (!p) return;
    p.setVolume(latest.current.volume);
    if (latest.current.audible) p.unMute();
    else p.mute();
  };
  useEffect(sound, [audible, volume]);

  useEffect(() => {
    let live = true;
    let made: YTPlayer | null = null;
    let stop = () => {};
    const fail = () => {
      stop();
      if (live) latest.current.onFail();
    };
    // YouTube puts its frame in place of the element it is given.
    const spot = document.createElement("div");
    box.current!.append(spot);
    loadYouTube().then((yt) => {
      if (!live) return;
      stop = watch(STUCK_MS.youtube, () => player.current?.getCurrentTime() ?? -1, () => player.current?.playVideo(), fail);
      made = new yt.Player(spot, {
        host: "https://www.youtube-nocookie.com",
        width: "100%",
        height: "100%",
        videoId: src,
        playerVars: { autoplay: 1, mute: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, playsinline: 1, rel: 0 },
        events: {
          onReady: () => {
            if (!live) return;
            player.current = made;
            sound();
            made?.playVideo();
          },
          onError: fail,
          onStateChange: ({ data }: { data: number }) => {
            if (!live) return;
            if (data === 1) latest.current.onPlaying();
            else if (data === 2) player.current?.playVideo();
            else if (data === 0) {
              if (!latest.current.loop) latest.current.onEnd();
              else {
                player.current?.seekTo(0, true);
                player.current?.playVideo();
              }
            }
          },
        },
      });
    }, fail);
    const at = box.current!;
    return () => {
      live = false;
      stop();
      player.current = null;
      try {
        made?.destroy();
      } catch {
        /* not ready yet */
      }
      at.replaceChildren();
    };
  }, [src]);

  return <div ref={box} className="scr-yt" />;
}
