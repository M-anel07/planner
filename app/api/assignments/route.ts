import Groq from "groq-sdk";
import { NextResponse } from "next/server";
import { buildUserPrompt, heuristicEstimate, SYSTEM_PROMPT } from "@/lib/ai-prompt";
import { normalizeHours, roundToQuarter } from "@/lib/normalize";
import { computeFreeHours, DEFAULT_SCHEDULER_OPTIONS } from "@/lib/scheduler";
import {
  AIResponseSchema,
  CreateAssignmentInputSchema,
  type AIResponse,
  type Assignment,
  type AvailabilityRule,
  type CreateAssignmentResponse,
  type Task,
} from "@/lib/types";
import { calculateUrgencyScore } from "@/lib/urgency";
import { overLimit, rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
/** Plafond quotidien d'appels à l'IA, tous visiteurs confondus. */
const AI_DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT) || 500;
const groq = process.env.GROQ_API_KEY ? new Groq({ apiKey: process.env.GROQ_API_KEY }) : null;

/** Disponibilités par défaut si le client n'en envoie pas : tous les soirs 18h-20h. */
const DEFAULT_AVAILABILITY: AvailabilityRule[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
  weekday,
  start_time: "18:00",
  end_time: "20:00",
}));

export async function POST(req: Request) {
  const limited = await rateLimit(req, "tasks", 120, 3600);
  if (limited) return limited;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = CreateAssignmentInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Requête invalide.", issues: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  const input = parsed.data;
  const now = new Date();

  // 1. Estimation IA (avec repli heuristique : l'ajout d'un devoir ne doit jamais échouer).
  let ai: AIResponse;
  let source: CreateAssignmentResponse["source"] = "ai";
  try {
    // Au-delà du quota, on bascule sur l'estimation locale plutôt que de refuser.
    if ((await rateLimit(req, "ai", 30, 3600)) || (await overLimit("ai-day", AI_DAILY_LIMIT, 86_400))) {
      throw new Error("quota atteint");
    }
    ai = await estimateWithGroq(input.title, input.deadline, input.course ?? null, input.description ?? null, now, input.exam, input.oral);
  } catch (err) {
    console.warn("[assignments] Estimation IA indisponible, repli heuristique :", (err as Error).message);
    ai = heuristicEstimate(input.title, input.description, input.exam, input.oral);
    source = "fallback";
  }

  // 2. Normalisation : somme des sous-tâches = estimated_hours (arrondi au quart d'heure).
  const estimated = roundToQuarter(ai.estimated_hours);
  const subtasks = normalizeHours(ai.subtasks, estimated);
  const totalHours = subtasks.reduce((s, t) => s + t.hours, 0);

  // 3. Score d'urgence avec les disponibilités de l'étudiant.
  const urgency = input.deadline ? urgencyFor(input.deadline) : { score: 0, feasible: true };

  function urgencyFor(deadline: string) {
  const limit = new Date(Date.parse(deadline) - DEFAULT_SCHEDULER_OPTIONS.deadlineBufferHours * 3_600_000);
  const freeHours = computeFreeHours(
    input.availability?.length ? input.availability : DEFAULT_AVAILABILITY,
    input.exceptions ?? [],
    now,
    limit,
    input.tz_offset_minutes,
    input.extra_free ?? [],
  );
  return calculateUrgencyScore({
    remainingHours: totalHours,
    freeHoursBeforeDeadline: freeHours,
    deadline,
    priority: ai.priority,
    now,
  });
  }

  // 4. Objet devoir complet.
  const assignmentId = crypto.randomUUID();
  const assignment: Assignment = {
    id: assignmentId,
    title: input.title,
    course: input.course?.trim() || null,
    description: input.description?.trim() || null,
    deadline: input.deadline ? new Date(input.deadline).toISOString() : null,
    status: "todo",
    ai_hours: totalHours,
    user_hours: null,
    complexity: ai.complexity,
    priority: ai.priority,
    confidence: ai.confidence,
    ai_rationale: ai.rationale,
    urgency_score: urgency.score,
    feasible: urgency.feasible,
    created_at: now.toISOString(),
  };
  const tasks: Task[] = subtasks.map((s, i) => ({
    id: crypto.randomUUID(),
    assignment_id: assignmentId,
    position: i + 1,
    title: s.title,
    hours: s.hours,
    status: "todo",
  }));

  const response: CreateAssignmentResponse = { assignment, tasks, skills: ai.skills, source };
  return NextResponse.json(response, { status: 201 });
}

/**
 * Appel Groq en mode JSON + validation Zod.
 * Un seul nouvel essai si le JSON est invalide, en renvoyant l'erreur au modèle.
 */
async function estimateWithGroq(
  title: string,
  deadline: string | null,
  course: string | null,
  description: string | null,
  now: Date,
  exam?: boolean,
  oral?: boolean,
): Promise<AIResponse> {
  if (!groq) throw new Error("GROQ_API_KEY absente");

  const messages: Groq.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: buildUserPrompt({ title, deadline, course, description, now, exam, oral }) },
  ];

  for (let attempt = 1; attempt <= 2; attempt++) {
    const completion = await groq.chat.completions.create(
      {
        model: MODEL,
        messages,
        temperature: 0.2,
        max_tokens: 2000, // gpt-oss raisonne avant de répondre : ces tokens comptent dans la limite
        response_format: { type: "json_object" },
      },
      { timeout: 15_000, maxRetries: 1 },
    );
    const content = completion.choices[0]?.message?.content ?? "";

    let json: unknown;
    try {
      json = JSON.parse(content);
    } catch {
      json = null;
    }
    const result = AIResponseSchema.safeParse(json);
    if (result.success) return result.data;

    if (attempt === 1) {
      messages.push(
        { role: "assistant", content },
        {
          role: "user",
          content: `Ta réponse ne respecte pas le schéma : ${JSON.stringify(
            result.error?.flatten().fieldErrors ?? "JSON invalide",
          )}. Renvoie uniquement l'objet JSON corrigé.`,
        },
      );
    }
  }
  throw new Error("Réponse IA invalide après 2 tentatives");
}
