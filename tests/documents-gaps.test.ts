/**
 * Tests : créneaux libres entre deux cours, conversion PDF → Markdown.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { courseGaps, DEFAULT_GAP_SETTINGS } from "../lib/gaps";
import { itemsToMarkdown, pdfToMarkdown } from "../lib/pdf-to-markdown";
import { replan } from "../lib/planner";
import type { AssignmentWithTasks, CourseEvent } from "../lib/types";

const TZ = 60; // Paris hiver
const MONDAY_8AM = new Date("2026-11-09T07:00:00.000Z");

// Lundi 9 nov (heures de Paris) : 8h–10h, 13h30–15h30, 17h–18h ; mardi 8h–12h.
const courses: CourseEvent[] = [
  ["2026-11-09T07:00:00Z", "2026-11-09T09:00:00Z"],
  ["2026-11-09T12:30:00Z", "2026-11-09T14:30:00Z"],
  ["2026-11-09T16:00:00Z", "2026-11-09T17:00:00Z"],
  ["2026-11-10T07:00:00Z", "2026-11-10T11:00:00Z"],
].map(([s, e], i) => ({ id: `c${i}`, title: `Cours ${i}`, starts_at: new Date(s).toISOString(), ends_at: new Date(e).toISOString() }));

const paris = (iso: string) => {
  const d = new Date(Date.parse(iso) + TZ * 60_000);
  return `${d.getUTCHours()}h${String(d.getUTCMinutes()).padStart(2, "0")}`;
};

test("trous entre deux cours : marge, pause déjeuner, durée minimale", () => {
  const gaps = courseGaps(courses, DEFAULT_GAP_SETTINGS, TZ);
  // 10h10–13h20 moins la pause 12h–13h → 10h15–12h (aligné au quart d'heure) ; 13h00–13h20 trop court.
  // 15h40–16h50 → 15h45–16h45 (1h).
  assert.deepEqual(
    gaps.map((g) => `${paris(g.starts_at)}-${paris(g.ends_at)}`),
    ["10h15-12h00", "15h45-16h45"],
  );
});

test("trous entre deux cours : sans pause déjeuner, sans marge, désactivable", () => {
  const gaps = courseGaps(courses, { ...DEFAULT_GAP_SETTINGS, keepLunch: false, marginMinutes: 0 }, TZ);
  assert.deepEqual(
    gaps.map((g) => `${paris(g.starts_at)}-${paris(g.ends_at)}`),
    ["10h00-13h30", "15h30-17h00"],
  );
  assert.equal(courseGaps(courses, { ...DEFAULT_GAP_SETTINGS, enabled: false }, TZ).length, 0);
});

test("trous entre deux cours : le planning y place du travail même hors des disponibilités", () => {
  const a: AssignmentWithTasks = {
    id: "A",
    title: "Devoir",
    course: null,
    deadline: "2026-11-10T22:59:00.000Z",
    status: "todo",
    ai_hours: 1.5,
    user_hours: null,
    complexity: "low",
    priority: 3,
    confidence: 0.7,
    ai_rationale: "",
    urgency_score: 50,
    feasible: true,
    created_at: MONDAY_8AM.toISOString(),
    tasks: [{ id: "t1", assignment_id: "A", position: 1, title: "Faire", hours: 1.5, status: "todo" }],
  };
  const out = replan(
    { assignments: [a], tasks: a.tasks, blocks: [], rules: [], exceptions: [], courses, gapSettings: DEFAULT_GAP_SETTINGS },
    MONDAY_8AM,
    TZ,
  );
  assert.equal(out.result.hasConflicts, false);
  assert.equal(paris(out.blocks[0].starts_at), "10h15");
});

/* ------------------------------ PDF ------------------------------ */

test("PDF → Markdown : titres, listes, paragraphes, numéros de page retirés", () => {
  const item = (str: string, y: number, size = 11, x = 72) => ({ str, x, y, width: str.length * size * 0.5, size });
  const md = itemsToMarkdown([
    [
      item("SAÉ 3.01 — Site vitrine", 760, 22),
      item("Livrables", 720, 15),
      item("• Maquette Figma de 5 écrans", 700),
      item("• Site intégré et responsive", 686),
      item("Le projet se fait en binôme et donne lieu à une", 650),
      item("soutenance de 10 minutes.", 636),
      item("1", 40),
    ],
  ]);
  assert.equal(
    md,
    [
      "# SAÉ 3.01 — Site vitrine",
      "",
      "## Livrables",
      "",
      "- Maquette Figma de 5 écrans",
      "- Site intégré et responsive",
      "",
      "Le projet se fait en binôme et donne lieu à une soutenance de 10 minutes.",
    ].join("\n"),
  );
});

/** PDF minimal valide (Helvetica), une ligne par entrée [taille, y, texte]. */
function makePdf(lines: [number, number, string][]): Uint8Array {
  const stream = lines.map(([size, y, text]) => `BT /F1 ${size} Tf 72 ${y} Td (${text}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

test("PDF → Markdown : vrai fichier PDF", async () => {
  const { markdown, pages } = await pdfToMarkdown(
    makePdf([
      [24, 740, "Projet Portfolio"],
      [11, 700, "- Creer 4 pages"],
      [11, 686, "- Deployer en ligne"],
      [11, 650, "A rendre avant le 20 novembre."],
    ]),
  );
  assert.equal(pages, 1);
  assert.match(markdown, /^# Projet Portfolio/);
  assert.match(markdown, /^- Creer 4 pages$/m);
  assert.match(markdown, /^A rendre avant le 20 novembre\.$/m);
});

