import { z } from "zod";

/* ------------------------------------------------------------------ */
/*  Primitives                                                         */
/* ------------------------------------------------------------------ */

/** ISO 8601 date-time string with an offset or "Z" (e.g. 2026-11-14T23:59:00.000Z). */
export const IsoDateTime = z.string().datetime({ offset: true });

/** "HH:MM" in 24h wall-clock time (00:00 – 24:00). */
export const TimeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, "Format attendu HH:MM");

/** Longueur max de la consigne d'une tâche (texte saisi ou importé d'un PDF). */
export const DESCRIPTION_MAX = 20_000;

export const ComplexitySchema = z.enum(["low", "medium", "high"]);
export type Complexity = z.infer<typeof ComplexitySchema>;

/** 1 = très faible … 5 = critique (implicite, déduite par l'IA). */
export const PrioritySchema = z.number().int().min(1).max(5);

export const AssignmentStatusSchema = z.enum(["todo", "in_progress", "done"]);
export type AssignmentStatus = z.infer<typeof AssignmentStatusSchema>;

export const TaskStatusSchema = z.enum(["todo", "in_progress", "done"]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TimeBlockStatusSchema = z.enum(["planned", "done", "skipped"]);
export type TimeBlockStatus = z.infer<typeof TimeBlockStatusSchema>;

/* ------------------------------------------------------------------ */
/*  Assignment (Devoir)                                                */
/* ------------------------------------------------------------------ */

export const AssignmentSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(2).max(200),
  course: z.string().trim().max(100).nullable(),
  /** Consigne / description du projet collée par l'étudiant (sert à affiner l'estimation). */
  description: z.string().max(DESCRIPTION_MAX).nullish(),
  /** null : tâche sans date, placée dans le temps libre restant. */
  deadline: IsoDateTime.nullable(),
  /** L'échéance n'est connue qu'au mois près (deadline = fin du mois). */
  month_only: z.boolean().optional(),
  status: AssignmentStatusSchema,
  /** Évaluation à réviser (quiz proposé). */
  exam: z.boolean().optional(),
  /** Oral : l'échéance est un passage à l'oral. */
  oral: z.boolean().optional(),
  /** Dernier résultat de quiz. */
  quiz: z.object({ score: z.number(), total: z.number(), at: z.string() }).optional(),
  /** Documents rattachés (liens). */
  files: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        url: z.string(),
        /** Étape concernée ; absent = toute la tâche. */
        step: z.string().optional(),
        /** Fichier gardé sur l'appareil (aucune adresse). */
        local: z.boolean().optional(),
        added_at: z.string(),
      }),
    )
    .optional(),
  /** Dossier de travail (Google Drive). */
  folder: z.object({ id: z.string(), url: z.string() }).optional(),
  /** Estimation brute de l'IA (heures). */
  ai_hours: z.number().positive().max(200),
  /** Correction manuelle de l'étudiant (prioritaire sur ai_hours si non null). */
  user_hours: z.number().positive().max(200).nullable(),
  complexity: ComplexitySchema,
  priority: PrioritySchema,
  /** Confiance de l'IA dans son estimation, 0..1. */
  confidence: z.number().min(0).max(1),
  ai_rationale: z.string().max(1000),
  urgency_score: z.number().int().min(0).max(100),
  feasible: z.boolean(),
  created_at: IsoDateTime,
});
export type Assignment = z.infer<typeof AssignmentSchema>;
export type TaskDocLink = NonNullable<Assignment["files"]>[number];

/* ------------------------------------------------------------------ */
/*  Task (Sous-tâche)                                                  */
/* ------------------------------------------------------------------ */

export const TaskSchema = z.object({
  id: z.string().min(1),
  assignment_id: z.string().min(1),
  /** Ordre d'exécution, commence à 1. */
  position: z.number().int().min(1),
  title: z.string().trim().min(1).max(120),
  hours: z.number().positive().max(100),
  status: TaskStatusSchema,
});
export type Task = z.infer<typeof TaskSchema>;

/* ------------------------------------------------------------------ */
/*  TimeBlock (Créneau de travail planifié)                            */
/* ------------------------------------------------------------------ */

export const TimeBlockSchema = z
  .object({
    id: z.string().min(1),
    user_id: z.string().min(1),
    task_id: z.string().min(1),
    starts_at: IsoDateTime,
    ends_at: IsoDateTime,
    status: TimeBlockStatusSchema,
    /** Bloc épinglé par l'étudiant : jamais déplacé par le recalcul. */
    locked: z.boolean(),
  })
  .refine((b) => Date.parse(b.ends_at) > Date.parse(b.starts_at), {
    message: "ends_at doit être postérieur à starts_at",
    path: ["ends_at"],
  });
export type TimeBlock = z.infer<typeof TimeBlockSchema>;

/* ------------------------------------------------------------------ */
/*  Disponibilités                                                     */
/* ------------------------------------------------------------------ */

export const AvailabilityRuleSchema = z
  .object({
    /** ISO : 1 = lundi … 7 = dimanche. */
    weekday: z.number().int().min(1).max(7),
    start_time: TimeOfDay,
    end_time: TimeOfDay,
  })
  .refine((r) => r.end_time > r.start_time, {
    message: "end_time doit être postérieur à start_time",
    path: ["end_time"],
  });
export type AvailabilityRule = z.infer<typeof AvailabilityRuleSchema>;

/** Indisponibilité ponctuelle (job, soirée, rendez-vous…). */
export const AvailabilityExceptionSchema = z
  .object({
    id: z.string().min(1).optional(),
    starts_at: IsoDateTime,
    ends_at: IsoDateTime,
    reason: z.string().max(120).optional(),
  })
  .refine((e) => Date.parse(e.ends_at) > Date.parse(e.starts_at), {
    message: "ends_at doit être postérieur à starts_at",
    path: ["ends_at"],
  });
export type AvailabilityException = z.infer<typeof AvailabilityExceptionSchema>;

/* ------------------------------------------------------------------ */
/*  Réponse de l'IA                                                    */
/* ------------------------------------------------------------------ */

export const AISubtaskSchema = z.object({
  title: z.string().trim().min(1).max(120),
  hours: z.number().positive().max(100),
});
export type AISubtask = z.infer<typeof AISubtaskSchema>;

export const AIResponseSchema = z.object({
  estimated_hours: z.number().min(0.5).max(200),
  complexity: ComplexitySchema,
  // Les LLM renvoient parfois 3.0 ou "3" : on arrondit avant de valider.
  priority: z.coerce.number().transform(Math.round).pipe(PrioritySchema),
  confidence: z.number().min(0).max(1),
  rationale: z.string().trim().min(1).max(1000),
  skills: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  subtasks: z.array(AISubtaskSchema).min(1).max(12),
});
export type AIResponse = z.infer<typeof AIResponseSchema>;

/* ------------------------------------------------------------------ */
/*  Contrats d'API                                                     */
/* ------------------------------------------------------------------ */

export const CreateAssignmentInputSchema = z.object({
  title: z.string().trim().min(2).max(200),
  deadline: IsoDateTime.nullable(),
  exam: z.boolean().optional(),
  oral: z.boolean().optional(),
  course: z.string().trim().max(100).optional().nullable(),
  description: z.string().trim().max(DESCRIPTION_MAX).optional().nullable(),
  /** Créneaux libres ponctuels en plus des règles (trous entre deux cours). */
  extra_free: z.array(z.object({ starts_at: IsoDateTime, ends_at: IsoDateTime })).max(2000).optional(),
  /** Disponibilités de l'étudiant, pour calculer l'urgence dès la création. */
  availability: z.array(AvailabilityRuleSchema).max(50).optional(),
  exceptions: z.array(AvailabilityExceptionSchema).max(2000).optional(),
  /** Décalage horaire du client en minutes à l'est d'UTC (Paris hiver = 60). */
  tz_offset_minutes: z.number().int().min(-840).max(840).optional(),
});
export type CreateAssignmentInput = z.infer<typeof CreateAssignmentInputSchema>;

export interface AssignmentWithTasks extends Assignment {
  tasks: Task[];
}

export interface CreateAssignmentResponse {
  assignment: Assignment;
  tasks: Task[];
  skills: string[];
  /** "ai" = estimation Groq, "fallback" = heuristique locale (clé absente / IA en erreur). */
  source: "ai" | "fallback";
}

/* ------------------------------------------------------------------ */
/*  Emploi du temps importé (cours)                                    */
/* ------------------------------------------------------------------ */

/** Événement importé d'un calendrier .ics (cours, TD…) : bloque le créneau pour le planning. */
export interface CourseEvent {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  location?: string;
  /** Agenda d'origine (renseigné à l'affichage). */
  calendarId?: string;
}

export interface TimetableSource {
  /** URL ICS (ADE, Google Agenda…) ou null si importé depuis un fichier. */
  url: string | null;
  label: string;
  synced_at: string;
}

/** Heures effectives : la correction de l'étudiant prime sur l'IA. */
export function effectiveHours(a: Pick<Assignment, "ai_hours" | "user_hours">): number {
  return a.user_hours ?? a.ai_hours;
}
