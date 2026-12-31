import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getLibraryItem, listLibrary } from "../api/client";
import type { LibraryItem, LibraryKind, LibraryMeta } from "../api/types";
import { AnatomyStudio } from "../components/anatomy/AnatomyStudio";
import { isAnatomyKitId } from "../components/anatomy/kits";
import {
  asLibraryFigures,
  asStringList,
  renderLibraryBody,
} from "../lib/libraryProse";
import { getOrgPublicCached } from "../lib/orgControls";
import { useToast } from "../lib/toast";

const TABS: Array<{ id: LibraryKind | ""; label: string }> = [
  { id: "", label: "All" },
  { id: "GUIDELINE", label: "Guidelines" },
  { id: "ANATOMY", label: "Anatomy" },
  { id: "CASE_STUDY", label: "Case studies" },
  { id: "JOURNAL", label: "Journals" },
  { id: "HOWTO", label: "How-to" },
];

const KIND_LABEL: Record<LibraryKind, string> = {
  GUIDELINE: "Guideline",
  ANATOMY: "Anatomy",
  JOURNAL: "Journal",
  HOWTO: "How-to",
  CASE_STUDY: "Case study",
};

function asMeta(raw: LibraryItem["meta"]): LibraryMeta {
  return raw && typeof raw === "object" ? raw : {};
}

function linkLabel(url: string) {
  if (/\.pdf(\?|$)/i.test(url)) return "Optional PDF";
  return "Open source";
}

export function LibraryPage() {
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [kind, setKind] = useState<LibraryKind | "">("");
  const [q, setQ] = useState(() => searchParams.get("q") ?? "");
  const [qDebounced, setQDebounced] = useState(() => (searchParams.get("q") ?? "").trim());

  useEffect(() => {
    const fromUrl = searchParams.get("q");
    if (fromUrl == null) return;
    setQ(fromUrl);
  }, [searchParams]);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [catalog, setCatalog] = useState<LibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState(false);
  const [active, setActive] = useState<LibraryItem | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; caption?: string } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setQDebounced(q.trim()), 250);
    return () => window.clearTimeout(t);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const rows = await listLibrary({});
        if (!cancelled) setCatalog(rows);
      } catch {
        /* hero counts best-effort */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setListError(false);
      try {
        const rows = await listLibrary({
          kind,
          q: qDebounced || undefined,
        });
        if (!cancelled) setItems(rows);
      } catch (err) {
        if (!cancelled) {
          setItems([]);
          setListError(true);
          toast(err instanceof Error ? err.message : "Library failed", "err");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind, qDebounced, toast]);

  useEffect(() => {
    const openId = searchParams.get("open");
    if (!openId) return;
    let cancelled = false;
    void (async () => {
      try {
        const full = await getLibraryItem(openId);
        if (cancelled) return;
        setActive(full);
        setStudioOpen(full.kind === "ANATOMY" && isAnatomyKitId(asMeta(full.meta).modelKit));
      } catch (err) {
        if (!cancelled) toast(err instanceof Error ? err.message : "Could not open article", "err");
      } finally {
        if (!cancelled) setSearchParams({}, { replace: true });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams, toast]);

  useEffect(() => {
    if (!active && !lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (lightbox) {
        setLightbox(null);
        return;
      }
      if (studioOpen) {
        setStudioOpen(false);
        return;
      }
      setActive(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, studioOpen, lightbox]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of catalog) map[item.kind] = (map[item.kind] || 0) + 1;
    return map;
  }, [catalog]);

  const activeMeta = active ? asMeta(active.meta) : {};
  const figures = asLibraryFigures(activeMeta.figures);
  const keyPoints = asStringList(activeMeta.keyPoints);
  const heroImage = typeof activeMeta.heroImage === "string" ? activeMeta.heroImage : "";
  const readingMinutes =
    typeof activeMeta.readingMinutes === "number" && activeMeta.readingMinutes > 0
      ? activeMeta.readingMinutes
      : null;
  const kitOk = isAnatomyKitId(activeMeta.modelKit);
  const anatomyAllowed = getOrgPublicCached().features.anatomy3d;
  const canStudio = !!active && active.kind === "ANATOMY" && kitOk && anatomyAllowed;
  const pdfUrl = activeMeta.previewUrl || active?.sourceUrl || null;

  async function openItem(item: LibraryItem) {
    try {
      const full = await getLibraryItem(item.id);
      setActive(full);
      setStudioOpen(false);
      setLightbox(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Open failed", "err");
    }
  }

  return (
    <div className="lib-page">
      <header className="lib-hero">
        <div>
          <p className="lib-kicker">Doctor library</p>
          <h1>Guidelines, cases & journals — photo articles</h1>
          <p className="muted">
            Read in-app with figures and takeaways. PDFs stay optional when a source file exists.
          </p>
        </div>
        <div className="lib-hero-stats">
          <span>{counts.GUIDELINE || 0} guidelines</span>
          <span>{counts.ANATOMY || 0} anatomy</span>
          <span>{counts.CASE_STUDY || 0} cases</span>
          <span>{counts.JOURNAL || 0} journals</span>
        </div>
      </header>

      <div className="lib-toolbar">
        <div className="lib-tabs" role="tablist">
          {TABS.map((tab) => (
            <button
              key={tab.id || "all"}
              type="button"
              role="tab"
              className={kind === tab.id ? "active" : ""}
              aria-selected={kind === tab.id}
              onClick={() => setKind(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input
          className="lib-search"
          placeholder="Search title, tags, body…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search library"
        />
      </div>

      {loading ? (
        <p className="muted">Loading library…</p>
      ) : listError ? (
        <p className="muted">Could not load library — check connection and Sync now, then retry.</p>
      ) : items.length === 0 ? (
        <p className="muted">No articles yet. Ask Super Admin to publish content.</p>
      ) : (
        <div className="lib-grid">
          {items.map((item) => {
            const meta = asMeta(item.meta);
            const cover = typeof meta.heroImage === "string" ? meta.heroImage : "";
            return (
              <button
                key={item.id}
                type="button"
                className={`lib-card ${cover ? "lib-card-photo" : ""} ${
                  item.kind === "CASE_STUDY" ? "lib-card-case" : ""
                }`}
                style={{ ["--lib-accent" as string]: item.coverAccent || "#0b5f4b" }}
                onClick={() => void openItem(item)}
              >
                {cover ? (
                  <span className="lib-card-cover">
                    <img src={cover} alt="" loading="lazy" />
                  </span>
                ) : null}
                <span className="lib-card-body">
                  <span className="lib-card-kind">{KIND_LABEL[item.kind]}</span>
                  <strong>{item.title}</strong>
                  <span className="muted">{item.summary}</span>
                  {(meta.author || meta.source) && (
                    <span className="lib-meta-line">
                      {[meta.author, meta.source].filter(Boolean).join(" · ")}
                    </span>
                  )}
                  {item.kind === "ANATOMY" && isAnatomyKitId(meta.modelKit) && (
                    <span className="lib-badge-3d">3D studio</span>
                  )}
                  {item.kind === "CASE_STUDY" && (
                    <span className="lib-badge-case">Teaching case</span>
                  )}
                  {item.tags?.length > 0 && (
                    <span className="lib-tags">
                      {item.tags.slice(0, 4).map((t) => (
                        <em key={t}>{t}</em>
                      ))}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {active && (
        <div
          className="wb-overlay lib-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (studioOpen || lightbox) return;
            setActive(null);
            setStudioOpen(false);
          }}
        >
          <article
            className={`wb-overlay-card lib-article lib-magazine ${studioOpen ? "lib-article-wide" : ""}`}
            onClick={(e) => e.stopPropagation()}
            style={{ ["--lib-accent" as string]: active.coverAccent || "#0b5f4b" }}
          >
            <header className="lib-article-head">
              <div>
                <span className="lib-card-kind">{KIND_LABEL[active.kind]}</span>
                <h2>{active.title}</h2>
                <p className="muted">{active.summary}</p>
                <p className="lib-meta-line">
                  {[
                    activeMeta.author,
                    activeMeta.source,
                    activeMeta.doi,
                    readingMinutes ? `${readingMinutes} min read` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="lib-article-actions">
                {active.kind === "ANATOMY" && kitOk && anatomyAllowed && (
                  <button
                    className="btn btn-sm"
                    type="button"
                    onClick={() => setStudioOpen((v) => !v)}
                  >
                    {studioOpen ? "Hide 3D" : "Open 3D studio"}
                  </button>
                )}
                {active.kind === "ANATOMY" && kitOk && !anatomyAllowed && (
                  <span className="muted small">3D Anatomy is locked by Super Admin.</span>
                )}
                {active.kind === "ANATOMY" && !kitOk && (
                  <span className="muted small">No 3D kit linked — ask Admin to set modelKit.</span>
                )}
                {pdfUrl && (
                  <a
                    className="btn btn-secondary btn-sm"
                    href={String(pdfUrl)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {linkLabel(String(pdfUrl))}
                  </a>
                )}
                {activeMeta.downloadUrl && activeMeta.downloadUrl !== pdfUrl && (
                  <a
                    className="btn btn-secondary btn-sm"
                    href={String(activeMeta.downloadUrl)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Download
                  </a>
                )}
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={() => {
                    setActive(null);
                    setStudioOpen(false);
                    setLightbox(null);
                  }}
                >
                  Close
                </button>
              </div>
            </header>

            {studioOpen && canStudio ? (
              <AnatomyStudio
                kitId={String(activeMeta.modelKit)}
                title={active.title}
                onClose={() => setStudioOpen(false)}
              />
            ) : (
              <div className="lib-magazine-layout">
                <div className="lib-magazine-main">
                  {heroImage ? (
                    <figure className="lib-hero-figure">
                      <button
                        type="button"
                        className="lib-hero-figure-btn"
                        onClick={() =>
                          setLightbox({
                            src: heroImage,
                            caption: active.title,
                          })
                        }
                      >
                        <img src={heroImage} alt="" />
                      </button>
                      <figcaption>Featured visual · tap to enlarge</figcaption>
                    </figure>
                  ) : null}

                  <div className="lib-prose">{renderLibraryBody(active.body)}</div>

                  {figures.length > 0 ? (
                    <section className="lib-gallery" aria-label="Figures">
                      <h3>Figures</h3>
                      <div className="lib-gallery-grid">
                        {figures.map((fig) => (
                          <figure key={fig.src} className="lib-gallery-item">
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({ src: fig.src, caption: fig.caption })
                              }
                            >
                              <img src={fig.src} alt={fig.caption || "Figure"} loading="lazy" />
                            </button>
                            {(fig.caption || fig.credit) && (
                              <figcaption>
                                {fig.caption}
                                {fig.credit ? (
                                  <span className="lib-credit"> · {fig.credit}</span>
                                ) : null}
                              </figcaption>
                            )}
                          </figure>
                        ))}
                      </div>
                    </section>
                  ) : null}
                </div>

                {keyPoints.length > 0 ? (
                  <aside className="lib-keypoints" aria-label="Key points">
                    <h3>Key points</h3>
                    <ol>
                      {keyPoints.map((point) => (
                        <li key={point}>{point}</li>
                      ))}
                    </ol>
                  </aside>
                ) : null}
              </div>
            )}
          </article>
        </div>
      )}

      {lightbox && (
        <div
          className="lib-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged figure"
          onClick={() => setLightbox(null)}
        >
          <figure onClick={(e) => e.stopPropagation()}>
            <img src={lightbox.src} alt={lightbox.caption || "Figure"} />
            {lightbox.caption ? <figcaption>{lightbox.caption}</figcaption> : null}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLightbox(null)}>
              Close
            </button>
          </figure>
        </div>
      )}
    </div>
  );
}
