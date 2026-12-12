import type { ReactNode } from "react";

export type LibraryFigure = {
  src: string;
  caption?: string;
  credit?: string;
};

function inlineFormat(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|!\[[^\]]*]\([^)]+\))/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    const img = part.match(/^!\[([^\]]*)]\(([^)]+)\)$/);
    if (img) {
      return (
        <span key={i} className="lib-inline-figure">
          <img src={img[2]} alt={img[1] || "Figure"} loading="lazy" />
          {img[1] ? <em>{img[1]}</em> : null}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function isBullet(line: string) {
  return /^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line);
}

function stripBullet(line: string) {
  return line.replace(/^[-*]\s+/, "").replace(/^\d+\.\s+/, "");
}

/** Renders markdown-ish library bodies with headings, lists, quotes, and figures. */
export function renderLibraryBody(body: string): ReactNode {
  const blocks = body.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return blocks.map((block, i) => {
    const lines = block.split("\n").filter((l, idx, arr) => !(idx === arr.length - 1 && l.trim() === ""));
    if (!lines.length) return null;
    const first = lines[0] || "";

    if (first.startsWith("> ")) {
      const quote = lines.map((l) => l.replace(/^>\s?/, "")).join(" ");
      return (
        <blockquote key={i} className="lib-callout">
          {inlineFormat(quote)}
        </blockquote>
      );
    }

    if (/^!\[[^\]]*]\([^)]+\)$/.test(first.trim()) && lines.length === 1) {
      const m = first.trim().match(/^!\[([^\]]*)]\(([^)]+)\)$/);
      if (m) {
        return (
          <figure key={i} className="lib-figure">
            <img src={m[2]} alt={m[1] || "Figure"} loading="lazy" />
            {m[1] ? <figcaption>{m[1]}</figcaption> : null}
          </figure>
        );
      }
    }

    if (first.startsWith("## ")) {
      const rest = lines.slice(1);
      const list = rest.length > 0 && rest.every(isBullet);
      return (
        <section key={i} className="lib-prose-block">
          <h4>{first.replace(/^##\s+/, "")}</h4>
          {list ? (
            <ul>
              {rest.map((line, j) => (
                <li key={j}>{inlineFormat(stripBullet(line))}</li>
              ))}
            </ul>
          ) : (
            rest.map((line, j) => <p key={j}>{inlineFormat(line)}</p>)
          )}
        </section>
      );
    }

    if (first.startsWith("# ")) {
      const rest = lines.slice(1);
      const list = rest.length > 0 && rest.every(isBullet);
      return (
        <section key={i} className="lib-prose-block">
          <h3>{first.replace(/^#\s+/, "")}</h3>
          {list ? (
            <ul>
              {rest.map((line, j) => (
                <li key={j}>{inlineFormat(stripBullet(line))}</li>
              ))}
            </ul>
          ) : (
            rest.map((line, j) => <p key={j}>{inlineFormat(line)}</p>)
          )}
        </section>
      );
    }

    if (lines.every(isBullet)) {
      return (
        <ul key={i} className="lib-prose-list">
          {lines.map((line, j) => (
            <li key={j}>{inlineFormat(stripBullet(line))}</li>
          ))}
        </ul>
      );
    }

    return (
      <section key={i} className="lib-prose-block">
        {lines.map((line, j) => (
          <p key={j}>{inlineFormat(isBullet(line) ? `• ${stripBullet(line)}` : line)}</p>
        ))}
      </section>
    );
  });
}

export function asLibraryFigures(raw: unknown): LibraryFigure[] {
  if (!Array.isArray(raw)) return [];
  const out: LibraryFigure[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const src = String((row as { src?: unknown }).src || "").trim();
    if (!src) continue;
    const caption = String((row as { caption?: unknown }).caption || "").trim();
    const credit = String((row as { credit?: unknown }).credit || "").trim();
    const fig: LibraryFigure = { src };
    if (caption) fig.caption = caption;
    if (credit) fig.credit = credit;
    out.push(fig);
  }
  return out;
}

export function asStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((v) => String(v).trim()).filter(Boolean);
}
