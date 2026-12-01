/**
 * Quiz de révision. Une liste de vocabulaire (« mot : traduction ») est transformée directement
 * en questions, avec des réponses exactes. Pour un cours rédigé, l'IA rédige les questions.
 */
import { z } from "zod";

export const QuestionSchema = z
  .object({
    question: z.string().trim().min(1).max(400),
    choices: z.array(z.string().trim().min(1).max(200)).min(2).max(4),
    /** Position de la bonne réponse. */
    answer: z.number().int().min(0),
    explanation: z.string().trim().max(500).default(""),
  })
  .refine((q) => q.answer < q.choices.length, { message: "réponse hors des choix", path: ["answer"] })
  .refine((q) => new Set(q.choices.map((c) => c.toLowerCase())).size === q.choices.length, {
    message: "choix en double",
    path: ["choices"],
  });
export type Question = z.infer<typeof QuestionSchema>;

export const QuizSchema = z.object({ questions: z.array(QuestionSchema).min(1).max(15) });

export const QUIZ_CONTENT_MIN = 30;

type Random = () => number;

export function shuffle<T>(list: T[], random: Random = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Mélange les choix : la place de la bonne réponse ne doit rien révéler. */
export function shuffleChoices(q: Question, random: Random = Math.random): Question {
  const right = q.choices[q.answer];
  const choices = shuffle(q.choices, random);
  return { ...q, choices, answer: choices.indexOf(right) };
}

export type Pair = [string, string];

/** Reconnaît une liste de vocabulaire ; null si le texte ressemble plutôt à un cours. */
export function parseVocabulary(text: string): Pair[] | null {
  const lines = text
    .split("\n")
    .map((l) => l.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, ""))
    .filter((l) => l && !l.startsWith("#"));
  const pairs: Pair[] = [];
  for (const line of lines) {
    const m = /^(.{1,60}?)(?:\s*[=:;\t]\s*|\s+[-–—→]\s+)(.{1,60})$/.exec(line);
    if (m && m[1].trim() && m[2].trim()) pairs.push([m[1].trim(), m[2].trim()]);
  }
  return pairs.length >= 4 && pairs.length >= lines.length * 0.8 ? pairs : null;
}

/** Questions à choix multiples tirées d'une liste, dans les deux sens. */
export function vocabularyQuiz(pairs: Pair[], count: number, random: Random = Math.random): Question[] {
  return shuffle(pairs, random)
    .slice(0, count)
    .map((pair, i) => {
      const [from, to] = i % 2 === 0 ? [0, 1] : [1, 0];
      const right = pair[to];
      const wrong = shuffle(
        [...new Set(pairs.map((p) => p[to]))].filter((x) => x.toLowerCase() !== right.toLowerCase()),
        random,
      ).slice(0, 3);
      return shuffleChoices(
        { question: `Qu’est-ce qui correspond à « ${pair[from]} » ?`, choices: [right, ...wrong], answer: 0, explanation: `${pair[0]} : ${pair[1]}` },
        random,
      );
    })
    .filter((q) => q.choices.length >= 2);
}
