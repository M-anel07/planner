/**
 * Tests : ordre de priorité, créneaux sur une ligne par jour, regroupement des sessions,
 * import / export iCalendar.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDayRanges, normalizeRules, parseDayRanges } from "../lib/availability";
import { buildExportEvents } from "../lib/calendar-export";
import { buildIcs, parseIcs } from "../lib/ics";
import { replan } from "../lib/planner";
import { scheduleAssignments } from "../lib/scheduler";
import { groupSessions } from "../lib/sessions";
import type { AssignmentWithTasks, AvailabilityRule, TimeBlock } from "../lib/types";

const TZ = 60;
const H = 3_600_000;
const MONDAY_8AM = new Date("2026-11-09T07:00:00.000Z");

function makeAssignment(id: string, deadline: string, taskHours: number[], urgency = 50): AssignmentWithTasks {
  return {
    id,
    title: `Devoir ${id}`,
    course: null,
    deadline,
    status: "todo",
    ai_hours: taskHours.reduce((s, h) => s + h, 0),
    user_hours: null,
    complexity: "medium",
    priority: 3,
    confidence: 0.7,
    ai_rationale: "",
    urgency_score: urgency,
    feasible: true,
    created_at: MONDAY_8AM.toISOString(),
    tasks: taskHours.map((hours, i) => ({
      id: `${id}-t${i + 1}`,
      assignment_id: id,
      position: i + 1,
      title: `Tâche ${i + 1}`,
      hours,
      status: "todo",
    })),
  };
}

/* ------------------------------ priorité ------------------------------ */

test("priorité : le rendu le plus proche passe avant, même avec une urgence plus faible", () => {
  const rules: AvailabilityRule[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start_time: "18:00", end_time: "20:00" }));
  const near = makeAssignment("N", "2026-11-11T22:59:00.000Z", [2], 10); // mercredi
  const far = makeAssignment("F", "2026-11-25T22:59:00.000Z", [6], 95); // 2 semaines
  const r = scheduleAssignments({ assignments: [far, near], rules, from: MONDAY_8AM, options: { tzOffsetMinutes: TZ } });
  const first = r.blocks[0];
  assert.equal(first.task_id, "N-t1", "le premier créneau (lundi soir) va au rendu le plus proche");
  assert.equal(r.hasConflicts, false);
});

/* ------------------------------ créneaux ------------------------------ */

test("créneaux : « 11h 15 18 22 » → 11h–15h et 18h–22h", () => {
  const r = parseDayRanges("11h 15 18 22");
  assert.ok(r.ok);
  assert.deepEqual(r.ranges, [
    { start_time: "11:00", end_time: "15:00" },
    { start_time: "18:00", end_time: "22:00" },
  ]);
  assert.equal(formatDayRanges(r.ranges), "11h–15h · 18h–22h");
});

test("créneaux : formats variés, demi-heures, erreurs", () => {
  const r = parseDayRanges("11h-15h, 18h30-22h");
  assert.ok(r.ok);
  assert.deepEqual(r.ranges[1], { start_time: "18:30", end_time: "22:00" });
  assert.equal(parseDayRanges("11h 15h 18h").ok, false); // nombre impair
  assert.equal(parseDayRanges("15h 11h").ok, false); // fin avant début
  assert.deepEqual(parseDayRanges(""), { ok: true, ranges: [] });
});

test("créneaux : plusieurs plages qui se chevauchent sur un jour → une seule", () => {
  const rules = normalizeRules([
    { weekday: 1, start_time: "18:00", end_time: "20:00" },
    { weekday: 1, start_time: "19:00", end_time: "22:00" },
    { weekday: 1, start_time: "18:00", end_time: "20:00" },
    { weekday: 1, start_time: "11:00", end_time: "15:00" },
    { weekday: 2, start_time: "10:00", end_time: "12:00" },
  ]);
  assert.deepEqual(rules, [
    { weekday: 1, start_time: "11:00", end_time: "15:00" },
    { weekday: 1, start_time: "18:00", end_time: "22:00" },
    { weekday: 2, start_time: "10:00", end_time: "12:00" },
  ]);
});

test("créneaux : le planning respecte exactement les horaires saisis", () => {
  const r = parseDayRanges("11h 15h 18h 22h");
  assert.ok(r.ok);
  const rules = r.ranges.map((x) => ({ weekday: 1, ...x }));
  const res = scheduleAssignments({
    assignments: [makeAssignment("A", "2026-11-12T22:59:00.000Z", [3, 3, 2])],
    rules,
    from: MONDAY_8AM,
    options: { tzOffsetMinutes: TZ },
  });
  for (const b of res.blocks) {
    const s = new Date(Date.parse(b.starts_at) + TZ * 60_000);
    const e = new Date(Date.parse(b.ends_at) + TZ * 60_000);
    const sh = s.getUTCHours() + s.getUTCMinutes() / 60;
    const eh = e.getUTCHours() + e.getUTCMinutes() / 60;
    const inside = (sh >= 11 && eh <= 15) || (sh >= 18 && eh <= 22);
    assert.ok(inside, `bloc hors créneau : ${sh}h → ${eh}h`);
  }
});

/* ------------------------------ sessions ------------------------------ */

test("sessions : blocs contigus d'un même devoir regroupés en un seul", () => {
  const a = makeAssignment("A", "2026-11-20T22:59:00.000Z", [1, 1]);
  const blocks: TimeBlock[] = [
    { id: "b1", user_id: "u", task_id: "A-t1", starts_at: "2026-11-09T17:00:00.000Z", ends_at: "2026-11-09T18:00:00.000Z", status: "planned", locked: false },
    { id: "b2", user_id: "u", task_id: "A-t2", starts_at: "2026-11-09T18:00:00.000Z", ends_at: "2026-11-09T19:00:00.000Z", status: "planned", locked: false },
    { id: "b3", user_id: "u", task_id: "A-t2", starts_at: "2026-11-10T17:00:00.000Z", ends_at: "2026-11-10T18:00:00.000Z", status: "planned", locked: false },
  ];
  const s = groupSessions(blocks, a.tasks, [a]);
  assert.equal(s.length, 2);
  assert.deepEqual(s[0].blockIds, ["b1", "b2"]);
  assert.equal(s[0].ends_at, "2026-11-09T19:00:00.000Z");
  assert.deepEqual(s[0].taskTitles, ["Tâche 1", "Tâche 2"]);
});

/* ------------------------------ ICS ------------------------------ */

const ADE_SAMPLE = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "UID:ade-1",
  "DTSTART:20261109T080000Z",
  "DTEND:20261109T100000Z",
  "SUMMARY:R3.01 Développement web",
  "LOCATION:Salle 104",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:weekly",
  "DTSTART;TZID=Europe/Paris:20261110T140000",
  "DTEND;TZID=Europe/Paris:20261110T160000",
  "RRULE:FREQ=WEEKLY;COUNT=3",
  "EXDATE;TZID=Europe/Paris:20261117T140000",
  "SUMMARY:Anglais",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:allday",
  "DTSTART;VALUE=DATE:20261111",
  "SUMMARY:Férié",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:cancel",
  "DTSTART:20261112T080000Z",
  "DTEND:20261112T090000Z",
  "STATUS:CANCELLED",
  "SUMMARY:Annulé",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

test("ics : lecture d'un emploi du temps (UTC, TZID, RRULE, EXDATE, journées entières ignorées)", () => {
  const ev = parseIcs(ADE_SAMPLE, { from: new Date("2026-11-01T00:00:00Z"), to: new Date("2026-12-31T00:00:00Z") });
  assert.deepEqual(
    ev.map((e) => [e.title, e.starts_at]),
    [
      ["R3.01 Développement web", "2026-11-09T08:00:00.000Z"],
      ["Anglais", "2026-11-10T13:00:00.000Z"], // 14h Paris = 13h UTC (hiver)
      ["Anglais", "2026-11-24T13:00:00.000Z"], // le 17 est exclu (EXDATE)
    ],
  );
  assert.equal(ev[0].location, "Salle 104");
});

test("ics : les cours importés bloquent le planning", () => {
  const courses = parseIcs(
    ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:c", "DTSTART:20261109T170000Z", "DTEND:20261109T190000Z", "SUMMARY:TD", "END:VEVENT", "END:VCALENDAR"].join("\n"),
    { from: new Date("2026-11-01T00:00:00Z") },
  );
  const a = makeAssignment("A", "2026-11-11T22:59:00.000Z", [2]);
  const out = replan(
    {
      assignments: [a],
      tasks: a.tasks,
      blocks: [],
      rules: [{ weekday: 1, start_time: "18:00", end_time: "20:00" }, { weekday: 2, start_time: "18:00", end_time: "20:00" }],
      exceptions: [],
      courses,
    },
    MONDAY_8AM,
    TZ,
  );
  // Lundi 18h–20h est pris par le TD → la session passe mardi.
  assert.equal(out.blocks.length, 1);
  assert.equal(out.blocks[0].starts_at, "2026-11-10T17:00:00.000Z");
});

test("ics : export → relecture, sessions regroupées et rendus", () => {
  const a = makeAssignment("A", "2026-11-20T22:59:00.000Z", [1, 1]);
  const blocks: TimeBlock[] = [
    { id: "b1", user_id: "u", task_id: "A-t1", starts_at: "2026-11-09T17:00:00.000Z", ends_at: "2026-11-09T18:00:00.000Z", status: "planned", locked: false },
    { id: "b2", user_id: "u", task_id: "A-t2", starts_at: "2026-11-09T18:00:00.000Z", ends_at: "2026-11-09T19:00:00.000Z", status: "planned", locked: false },
  ];
  const events = buildExportEvents({ assignments: [a], tasks: a.tasks, blocks });
  assert.equal(events.length, 2); // 1 session regroupée + 1 rendu
  const ics = buildIcs(events, { name: "MMI Planner", now: MONDAY_8AM });
  assert.ok(ics.includes("BEGIN:VALARM"));
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, "ligne trop longue");
  const back = parseIcs(ics, { from: new Date("2026-11-01T00:00:00Z") });
  assert.equal(back.length, 2);
  assert.equal(back[0].starts_at, "2026-11-09T17:00:00.000Z");
  assert.equal(back[0].ends_at, "2026-11-09T19:00:00.000Z");
  void H;
});
