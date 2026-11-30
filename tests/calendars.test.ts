import { test } from "node:test";
import assert from "node:assert/strict";
import { flattenEvents, shortName, upsertCalendar, type CalendarSource } from "../lib/calendars";

const event = (id: string, hour: number) => ({
  id,
  title: id,
  starts_at: `2026-12-01T${String(hour).padStart(2, "0")}:00:00.000Z`,
  ends_at: `2026-12-01T${String(hour + 1).padStart(2, "0")}:00:00.000Z`,
});

const calendar = (id: string, url: string | null, events: CalendarSource["events"]): CalendarSource => ({
  id,
  url,
  label: id,
  synced_at: "2026-11-30T08:00:00.000Z",
  events,
});

test("agendas : fusion triée, sans doublons ni sessions créées par l'app", () => {
  const out = flattenEvents([
    calendar("perso", "https://a.example/a.ics", [event("dentiste|1", 14), event("session-x@mmi-planner|2", 18)]),
    calendar("boulot", "https://b.example/b.ics", [event("reunion|3", 9), event("dentiste|1", 14)]),
  ]);
  assert.deepEqual(out.map((e) => e.id), ["reunion|3", "dentiste|1"]);
});

test("agendas : réimporter le même lien remplace, un autre lien s'ajoute", () => {
  const first = [calendar("a", "https://a.example/a.ics", [event("1", 9)])];
  const replaced = upsertCalendar(first, calendar("b", "https://a.example/a.ics", [event("2", 10)]));
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0].id, "a");
  assert.equal(replaced[0].events[0].id, "2");
  assert.equal(upsertCalendar(first, calendar("c", "https://c.example/c.ics", [])).length, 2);
});

test("agendas : noms raccourcis et renommés, sans toucher aux noms d'origine", () => {
  const long = "Héberg et cybersécurité - DUPONT Camille - BUT3.FI-FA.DWeb-DI.TDC, BUT3.FI-FA.DWeb-DI.TDC - AP [CODE123] - TD";
  assert.equal(shortName(long, 2), "Héberg et cybersécurité - DUPONT Camille");
  assert.equal(shortName(long, 1), "Héberg et cybersécurité");
  assert.equal(shortName(long), long);
  const source = calendar("cours", null, [{ ...event("c|1", 9), title: long }]);
  const [shown] = flattenEvents([{ ...source, keepParts: 1, names: { "Héberg et cybersécurité": "Cyber" } }]);
  assert.equal(shown.title, "Cyber");
  assert.equal(shown.calendarId, "cours");
  assert.equal(source.events[0].title, long);
});

test("agendas : relire un lien garde les noms choisis", () => {
  const named = { ...calendar("a", "https://a.example/a.ics", []), keepParts: 2, names: { X: "Y" } };
  const [out] = upsertCalendar([named], calendar("b", "https://a.example/a.ics", [event("2", 10)]));
  assert.deepEqual([out.keepParts, out.names, out.events.length], [2, { X: "Y" }, 1]);
});
