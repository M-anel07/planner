/**
 * Tests : quiz de vocabulaire, validation des questions, QR code de synchronisation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import jsQR from "jsqr";
import QRCode from "qrcode";
import { parseVocabulary, QuizSchema, shuffleChoices, vocabularyQuiz } from "../lib/quiz";
import { generateCode } from "../lib/sync/crypto";
import { codeFromQr, syncLink } from "../lib/sync/qr";

const LIST = `# Unit 3
- deadline : date limite
- feedback = retour
- layout - mise en page
- to launch : lancer
- audience : public`;

test("vocabulaire : liste reconnue, cours rédigé ignoré", () => {
  assert.equal(parseVocabulary(LIST)?.length, 5);
  assert.equal(parseVocabulary("La communication est un processus.\nElle comprend un émetteur et un récepteur.\nNote : à revoir.\nFin."), null);
});

test("quiz de vocabulaire : une seule bonne réponse, juste dans les deux sens", () => {
  const pairs = parseVocabulary(LIST)!;
  const questions = vocabularyQuiz(pairs, 10);
  assert.equal(questions.length, 5);
  for (const q of questions) {
    const asked = /« (.+) »/.exec(q.question)![1];
    const pair = pairs.find((p) => p.includes(asked))!;
    assert.ok(pair.includes(q.choices[q.answer]));
    assert.equal(q.choices.filter((c) => pair.includes(c)).length, 1);
  }
  assert.ok(QuizSchema.safeParse({ questions }).success);
});

test("questions de l'IA : réponse hors choix ou choix en double refusés", () => {
  const q = { question: "?", choices: ["a", "b"], answer: 2, explanation: "" };
  assert.equal(QuizSchema.safeParse({ questions: [q] }).success, false);
  assert.equal(QuizSchema.safeParse({ questions: [{ ...q, answer: 0, choices: ["a", "A"] }] }).success, false);
  const mixed = shuffleChoices({ ...q, answer: 1 }, () => 0);
  assert.equal(mixed.choices[mixed.answer], "b");
});

test("QR code : l'image générée se relit et redonne le code", () => {
  const code = generateCode();
  const link = syncLink("https://exemple.fr", code);
  const { modules } = QRCode.create(link);
  const scale = 4;
  const size = (modules.size + 8) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const mx = Math.floor(x / scale) - 4;
      const my = Math.floor(y / scale) - 4;
      if (mx >= 0 && my >= 0 && mx < modules.size && my < modules.size && modules.get(my, mx)) {
        pixels.set([0, 0, 0, 255], (y * size + x) * 4);
      }
    }
  }
  assert.equal(codeFromQr(jsQR(pixels, size, size)!.data), code);
  assert.equal(codeFromQr("https://autre.example/page"), null);
  assert.equal(codeFromQr(""), null);
});
