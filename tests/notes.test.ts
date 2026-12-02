/**
 * Tests : note en vrac, jalons du calendrier.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { milestonesOn } from "../lib/milestones";
import { cleanParsed, ParsedNoteSchema } from "../lib/parse-note";
import { manualTask } from "../lib/tasks";

const NOTE = "Rendu du dossier UX avec Lucas pour vendredi prochain, lien https://www.figma.com/file/abc, oral de 10 min";
const base = { title: "Dossier UX", kind: "devoir", date: "2026-12-11", time: null, course: "UX", description: "Avec Lucas", link: null };

test("note en vrac : champs conservés quand ils sont plausibles", () => {
  const out = cleanParsed(ParsedNoteSchema.parse({ ...base, link: "https://www.figma.com/file/abc" }), NOTE, "2026-12-02");
  assert.equal(out.date, "2026-12-11");
  assert.equal(out.link, "https://www.figma.com/file/abc");
});

test("note en vrac : date passée ou impossible, lien inventé et réponse bancale écartés", () => {
  const parse = (extra: object) => cleanParsed(ParsedNoteSchema.parse({ ...base, ...extra }), NOTE, "2026-12-02");
  assert.equal(parse({ date: "2026-11-30" }).date, null);
  assert.equal(parse({ date: "2026-02-30" }).date, null);
  assert.equal(parse({ date: "2026-12-11", time: "14:00" }).time, "14:00");
  assert.equal(parse({ date: null, time: "14:00" }).time, null);
  assert.equal(parse({ link: "https://autre.example/page" }).link, null);
  assert.equal(parse({ link: "javascript:alert(1)" }).link, null);
  const weird = ParsedNoteSchema.parse({ title: 5, kind: "autre", date: "demain", time: 9 });
  assert.deepEqual([weird.title, weird.kind, weird.date, weird.time], ["", "devoir", null, null]);
});

test("jalons : rendu, oral (avec heure) et évaluation le bon jour, rien pour un mois ou une tâche finie", () => {
  const make = (id: string, deadline: string, extra: object = {}) => ({
    ...manualTask({ title: id, deadline, course: null, description: null }, 1, id, new Date()).assignment,
    ...extra,
  });
  const day = new Date(2026, 11, 11);
  const list = [
    make("rendu", new Date(2026, 11, 11, 23, 59).toISOString()),
    make("oral", new Date(2026, 11, 11, 14, 0).toISOString(), { oral: true }),
    make("controle", new Date(2026, 11, 11, 23, 59).toISOString(), { exam: true }),
    make("mois", new Date(2026, 11, 31, 23, 59).toISOString(), { month_only: true }),
    make("fini", new Date(2026, 11, 11, 23, 59).toISOString(), { status: "done" }),
    make("autre-jour", new Date(2026, 11, 12, 23, 59).toISOString()),
  ];
  const out = milestonesOn(list, day);
  assert.deepEqual(out.map((m) => [m.id, m.label, m.time]), [
    ["oral", "Oral", "14:00"],
    ["controle", "Évaluation", null],
    ["rendu", "Jour du rendu", null],
  ]);
  assert.equal(milestonesOn(list, new Date(2026, 11, 31)).length, 0);
});
