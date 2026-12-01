"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { Check, X } from "lucide-react";
import Choices from "@/components/Choices";
import PageHeader from "@/components/PageHeader";
import PdfImport from "@/components/PdfImport";
import { parseVocabulary, QUIZ_CONTENT_MIN, vocabularyQuiz, type Question } from "@/lib/quiz";
import { useStore } from "@/lib/store";
import { DESCRIPTION_MAX } from "@/lib/types";

export default function QuizPage() {
  const { id } = useParams<{ id: string }>();
  const { state, editTask, saveQuizScore } = useStore();
  const task = state.assignments.find((a) => a.id === id);
  const [draft, setDraft] = useState(task?.description ?? "");
  const [count, setCount] = useState(10);
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [wrong, setWrong] = useState<Question[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!task) return <PageHeader title="Tâche introuvable" back={{ href: "/taches", label: "Tâches" }} />;
  const vocabulary = parseVocabulary(draft);

  const play = (list: Question[]) => {
    setQuestions(list);
    setIndex(0);
    setPicked(null);
    setWrong([]);
  };

  const start = async () => {
    const content = draft.trim();
    if (content !== (task.description ?? "")) editTask(id, { description: content || null });
    setError(null);
    if (vocabulary) return play(vocabularyQuiz(vocabulary, count));
    if (content.length < QUIZ_CONTENT_MIN) return setError("Ajoute d'abord ce que tu dois réviser.");
    setBusy(true);
    try {
      const res = await fetch("/api/quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: task.title, course: task.course, content, count }),
      });
      const body = (await res.json().catch(() => null)) as { questions?: Question[]; error?: string } | null;
      if (!res.ok || !body?.questions) throw new Error(body?.error ?? "Quiz impossible à préparer.");
      play(body.questions);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Quiz impossible à préparer.");
    } finally {
      setBusy(false);
    }
  };

  const header = <PageHeader title="Quiz" subtitle={task.title} back={{ href: `/taches/${id}`, label: "La tâche" }} />;

  if (!questions) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        {header}
        <div>
          <label className="block">
            <span className="label">Ce que tu dois réviser</span>
            <textarea
              className="field"
              rows={9}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={DESCRIPTION_MAX}
              placeholder={"Liste de vocabulaire, une ligne par mot :\ndeadline : date limite\nfeedback : retour\n\nOu colle ton cours."}
            />
          </label>
          <PdfImport onText={(t) => setDraft((d) => [d, t].filter(Boolean).join("\n\n").slice(0, DESCRIPTION_MAX))} />
          {vocabulary && <p className="text-sm font-semibold">Liste de vocabulaire reconnue : {vocabulary.length} mots.</p>}
        </div>
        <Choices
          legend="Nombre de questions"
          value={count}
          onChange={setCount}
          options={[5, 10, 15].map((n) => ({ value: n, label: String(n) }))}
        />
        {error && (
          <p role="alert" className="rounded-lg bg-menthe px-4 py-3 font-semibold">
            {error}
          </p>
        )}
        <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={start}>
          {busy ? "Préparation des questions…" : "Commencer le quiz"}
        </button>
        {task.quiz && (
          <p className="text-center text-ardoise">
            Dernier résultat : {task.quiz.score} sur {task.quiz.total}.
          </p>
        )}
      </div>
    );
  }

  if (index >= questions.length) {
    const score = questions.length - wrong.length;
    return (
      <div className="mx-auto max-w-2xl space-y-4 text-center">
        {header}
        <p className="text-5xl font-bold">
          {score} / {questions.length}
        </p>
        <p className="text-ardoise">{wrong.length === 0 ? "Sans faute, bravo." : "Rejoue tes erreurs pour les retenir."}</p>
        {wrong.length > 0 && (
          <button type="button" className="btn btn-primary w-full" onClick={() => play(wrong)}>
            Refaire mes {wrong.length} erreur{wrong.length > 1 ? "s" : ""}
          </button>
        )}
        <button type="button" className="btn btn-outline w-full" onClick={() => setQuestions(null)}>
          Nouveau quiz
        </button>
      </div>
    );
  }

  const q = questions[index];
  const answer = (choice: number) => {
    setPicked(choice);
    if (choice !== q.answer) setWrong([...wrong, q]);
  };
  const next = () => {
    if (index + 1 === questions.length) saveQuizScore(id, questions.length - wrong.length, questions.length);
    setIndex(index + 1);
    setPicked(null);
  };

  return (
    <div className="mx-auto max-w-2xl">
      {header}
      <p className="mb-2 text-sm text-ardoise">
        Question {index + 1} sur {questions.length}
      </p>
      <h2 className="mb-4 text-xl font-bold break-words">{q.question}</h2>
      <ul className="space-y-2">
        {q.choices.map((choice, i) => {
          const done = picked !== null;
          const right = done && i === q.answer;
          const bad = done && i === picked && i !== q.answer;
          return (
            <li key={choice}>
              <button
                type="button"
                disabled={done}
                onClick={() => answer(i)}
                className={`flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg border-2 px-4 py-2 text-left disabled:cursor-default ${
                  right ? "border-turquoise bg-menthe font-semibold" : bad ? "border-marine bg-brume" : "border-ligne hover:border-marine"
                }`}
              >
                <span className="min-w-0 flex-1 break-words">{choice}</span>
                {right && <Check className="h-5 w-5 shrink-0" aria-label="Bonne réponse" />}
                {bad && <X className="h-5 w-5 shrink-0" aria-label="Ta réponse, incorrecte" />}
              </button>
            </li>
          );
        })}
      </ul>
      {picked !== null && (
        <div className="mt-4 space-y-3" aria-live="polite">
          <p className="rounded-lg bg-givre px-4 py-3">
            <strong>{picked === q.answer ? "Juste." : "Raté."}</strong> {q.explanation}
          </p>
          <button type="button" className="btn btn-primary w-full" autoFocus onClick={next}>
            {index + 1 === questions.length ? "Voir mon résultat" : "Question suivante"}
          </button>
        </div>
      )}
    </div>
  );
}
