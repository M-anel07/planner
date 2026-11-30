/**
 * PDF → Markdown.
 *
 * `itemsToMarkdown` est pur (testable) : il reçoit les fragments de texte positionnés extraits
 * par pdf.js et reconstitue lignes, paragraphes, titres (taille de police) et listes.
 * `pdfToMarkdown` (serveur) fait l'extraction avec unpdf.
 */

export interface PdfTextItem {
  str: string;
  /** Position (points PDF, origine en bas à gauche). */
  x: number;
  y: number;
  width: number;
  /** Taille de police approximative. */
  size: number;
}

interface Line {
  y: number;
  size: number;
  x: number;
  text: string;
}

const BULLET_RE = /^[•●◦▪■□➢➤►–—*·-]\s*/;
const NUMBERED_RE = /^(\d{1,2}|[a-zA-Z])[.)]\s+/;
const PAGE_NUMBER_RE = /^(page\s*)?\d{1,3}(\s*(\/|sur|of)\s*\d{1,3})?$/i;

function toLines(items: PdfTextItem[]): Line[] {
  const sorted = items
    .filter((i) => i.str.length > 0)
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; size: number; items: PdfTextItem[] }[] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= Math.max(2, Math.min(last.size, it.size) * 0.5)) {
      last.items.push(it);
      last.size = Math.max(last.size, it.size);
    } else {
      lines.push({ y: it.y, size: it.size, items: [it] });
    }
  }
  return lines
    .map((l) => {
      const parts = l.items.sort((a, b) => a.x - b.x);
      let text = "";
      let prevEnd = -Infinity;
      for (const p of parts) {
        const gap = p.x - prevEnd;
        if (text && !/\s$/.test(text) && !/^\s/.test(p.str) && gap > p.size * 0.15) text += " ";
        text += p.str;
        prevEnd = p.x + p.width;
      }
      return { y: l.y, size: l.size, x: parts[0].x, text: text.replace(/\s+/g, " ").trim() };
    })
    .filter((l) => l.text.length > 0);
}

/** Taille de police "corps de texte" : la plus fréquente, pondérée par le nombre de caractères. */
function bodySize(lines: Line[]): number {
  const weight = new Map<number, number>();
  for (const l of lines) {
    const k = Math.round(l.size * 2) / 2;
    weight.set(k, (weight.get(k) ?? 0) + l.text.length);
  }
  let best = 10;
  let bestW = -1;
  for (const [k, w] of weight) if (w > bestW) [best, bestW] = [k, w];
  return best;
}

export function itemsToMarkdown(pages: PdfTextItem[][]): string {
  const pageLines = pages.map(toLines);
  const body = bodySize(pageLines.flat());
  const out: string[] = [];
  let para = "";

  const flush = () => {
    if (para) out.push(para, "");
    para = "";
  };

  for (const lines of pageLines) {
    let prev: Line | null = null;
    for (const l of lines) {
      if (PAGE_NUMBER_RE.test(l.text)) continue;
      const ratio = l.size / body;
      const shortLine = l.text.length <= 90;

      if (ratio >= 1.6 && shortLine) {
        flush();
        out.push(`# ${l.text}`, "");
      } else if (ratio >= 1.25 && shortLine) {
        flush();
        out.push(`## ${l.text}`, "");
      } else if (ratio >= 1.1 && shortLine && !/[.,;:]$/.test(l.text)) {
        flush();
        out.push(`### ${l.text}`, "");
      } else if (BULLET_RE.test(l.text) && l.text.replace(BULLET_RE, "").length > 0) {
        flush();
        para = `- ${l.text.replace(BULLET_RE, "")}`;
      } else if (NUMBERED_RE.test(l.text) && /^\d/.test(l.text)) {
        flush();
        para = l.text.replace(/^(\d{1,2})[.)]\s+/, "$1. ");
      } else {
        const gap = prev ? prev.y - l.y : 0;
        const newParagraph = !prev || gap > l.size * 1.8 || (para.startsWith("- ") && l.x <= prev.x - 2);
        if (newParagraph) {
          flush();
          para = l.text;
        } else if (para.endsWith("-") && /^[a-zà-ÿ]/.test(l.text)) {
          para = para.slice(0, -1) + l.text; // mot coupé en fin de ligne
        } else {
          para = para ? `${para} ${l.text}` : l.text;
        }
      }
      prev = l;
    }
    flush();
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    // Listes compactes : pas de ligne vide entre deux éléments consécutifs.
    .replace(/^((?:- |\d+\. ).*)\n\n(?=- |\d+\. )/gm, "$1\n")
    .replace(/^((?:- |\d+\. ).*)\n\n(?=- |\d+\. )/gm, "$1\n")
    .trim();
}

/** Extraction serveur (Node) : Buffer PDF → Markdown. */
export async function pdfToMarkdown(data: Uint8Array): Promise<{ markdown: string; pages: number }> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(data);
  const pages: PdfTextItem[][] = [];
  const numPages = pdf.numPages;
  const maxPages = Math.min(numPages, 60);
  for (let i = 1; i <= maxPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const items: PdfTextItem[] = [];
    for (const raw of content.items) {
      if (!("str" in raw)) continue;
      const [a, b, , , e, f] = raw.transform as number[];
      items.push({ str: raw.str, x: e, y: f, width: raw.width, size: Math.hypot(a, b) || raw.height || 10 });
    }
    pages.push(items);
  }
  await pdf.cleanup?.();
  return { markdown: itemsToMarkdown(pages), pages: numPages };
}
