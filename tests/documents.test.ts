/**
 * Tests : liens de documents, étapes modifiables, dossiers Google Drive (réseau simulé).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { docsFor, folderPath, linkName, safeUrl } from "../lib/docs";
import { ensureFolder, uploadFile } from "../lib/drive";
import { autoReplan, changeSteps, EMPTY_STATE, type AppState } from "../lib/state";
import { manualTask } from "../lib/tasks";

const NOW = new Date(2026, 10, 9, 8, 0);

test("liens : seuls les liens web sont acceptés", () => {
  assert.equal(safeUrl("drive.google.com/drive/folders/abc"), "https://drive.google.com/drive/folders/abc");
  assert.equal(safeUrl("javascript:alert(1)"), null);
  assert.equal(safeUrl("data:text/html,x"), null);
  assert.equal(safeUrl("bonjour"), null);
  assert.equal(linkName("https://drive.google.com/drive/folders/abc"), "Dossier Drive");
});

test("documents d'une session : ceux de l'étape, puis ceux de toute la tâche", () => {
  const file = (id: string, step?: string) => ({ id, name: id, url: "https://a.example", step, added_at: "" });
  const out = docsFor({ files: [file("general"), file("autre", "s2"), file("etape", "s1"), file("orpheline", "x")] }, ["s1"], ["s1", "s2"]);
  assert.deepEqual(out.map((f) => f.id), ["etape", "general", "orpheline"]);
  assert.deepEqual(folderPath({ title: " Maquette ", course: null }), ["Mon Agenda", "Sans matière", "Maquette"]);
});

test("étapes : la durée suit les étapes et le planning est refait", () => {
  const { assignment, tasks } = manualTask(
    { title: "Dossier", deadline: new Date(2026, 10, 16, 23, 0).toISOString(), course: null, description: null },
    1,
    "d",
    NOW,
  );
  const rules = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start_time: "18:00", end_time: "20:00" }));
  const base: AppState = autoReplan({ ...EMPTY_STATE, rules, assignments: [assignment], tasks }, NOW);
  const longer = autoReplan(
    changeSteps(base, "d", (list) => [
      { ...list[0], hours: 3 },
      { ...list[0], id: "d-2", title: "Relire", hours: 0.5 },
    ]),
    NOW,
  );
  const minutes = longer.blocks.reduce((n, b) => n + (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60_000, 0);
  assert.equal(minutes, 210);
  assert.equal(longer.assignments[0].user_hours, 3.5);
  const removed = changeSteps(longer, "d", (list) => list.filter((t) => t.id !== "d-2"));
  assert.ok(removed.blocks.every((b) => b.task_id !== "d-2"));
  assert.equal(changeSteps(removed, "d", () => []), removed);
});

test("Drive : réutilise un dossier existant, crée les manquants, envoie un fichier", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push(method);
    assert.equal((init.headers as Record<string, string>).Authorization, "Bearer jeton");
    if (input === "https://envoi.example/session") return Response.json({ id: "f", webViewLink: "https://drive/f" });
    if (input.includes("uploadType=resumable")) return new Response(null, { headers: { location: "https://envoi.example/session" } });
    if (method === "POST") return Response.json({ id: "nouveau", webViewLink: "https://drive/nouveau" });
    const found = decodeURIComponent(input).includes("name='Mon Agenda'") ? [{ id: "racine", webViewLink: "https://drive/racine" }] : [];
    return Response.json({ files: found });
  });
  const folder = await ensureFolder("jeton", ["Mon Agenda", "L'anglais"]);
  assert.deepEqual(folder, { id: "nouveau", url: "https://drive/nouveau" });
  assert.deepEqual(calls, ["GET", "GET", "POST"]);
  const sent = await uploadFile("jeton", folder.id, new File(["x"], "rapport.pdf"));
  assert.equal(sent.url, "https://drive/f");
});
