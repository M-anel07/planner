/**
 * Score d'Urgence — fonction pure, sans effet de bord.
 *
 *   pression  = heures_restantes / heures_libres_avant_deadline   (plafonnée à 1.5)
 *   proximité = 1 - jours_restants / 14                            (bornée à [0, 1])
 *   priorité  = (priority_ia - 1) / 4
 *   score     = 100 * (0.55 * min(pression, 1.5) / 1.5 + 0.30 * proximité + 0.15 * priorité)
 */

export const PRESSURE_CAP = 1.5;
export const PROXIMITY_HORIZON_DAYS = 14;
export const WEIGHTS = { pressure: 0.55, proximity: 0.3, priority: 0.15 } as const;

const MS_PER_DAY = 86_400_000;

export interface UrgencyInput {
  /** Heures de travail encore à faire sur le devoir. */
  remainingHours: number;
  /** Heures libres (disponibilités) entre maintenant et la deadline. */
  freeHoursBeforeDeadline: number;
  deadline: Date | string;
  /** Priorité implicite déduite par l'IA, 1..5. */
  priority: number;
  /** Injectable pour les tests et le rendu côté serveur. */
  now?: Date;
}

export interface UrgencyResult {
  /** Entier 0..100. */
  score: number;
  /** true si les heures libres suffisent à couvrir le travail restant. */
  feasible: boolean;
  /** Détail des composantes (utile pour l'UI / le debug). */
  components: { pressure: number; proximity: number; priority: number };
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function calculateUrgencyScore(input: UrgencyInput): UrgencyResult {
  const now = input.now ?? new Date();
  const deadline = input.deadline instanceof Date ? input.deadline : new Date(input.deadline);
  const remaining = Math.max(0, finite(input.remainingHours));
  const free = Math.max(0, finite(input.freeHoursBeforeDeadline));

  // Pression : plus de travail que de temps libre → saturée à 1.5.
  let pressure: number;
  if (remaining === 0) pressure = 0;
  else if (free === 0) pressure = PRESSURE_CAP;
  else pressure = Math.min(remaining / free, PRESSURE_CAP);

  const daysRemaining = Math.max(0, (deadline.getTime() - now.getTime()) / MS_PER_DAY);
  const proximity = clamp(1 - daysRemaining / PROXIMITY_HORIZON_DAYS, 0, 1);

  const priority = (clamp(Math.round(finite(input.priority, 1)), 1, 5) - 1) / 4;

  const raw =
    100 *
    (WEIGHTS.pressure * (Math.min(pressure, PRESSURE_CAP) / PRESSURE_CAP) +
      WEIGHTS.proximity * proximity +
      WEIGHTS.priority * priority);

  return {
    score: clamp(Math.round(raw), 0, 100),
    feasible: remaining <= free + 1e-9,
    components: { pressure, proximity, priority },
  };
}

export type UrgencyLevel = "high" | "medium" | "low";

/** 🔴 ≥ 75 · 🟠 50..74 · 🟢 < 50 */
export function urgencyLevel(score: number): UrgencyLevel {
  if (score >= 75) return "high";
  if (score >= 50) return "medium";
  return "low";
}

function finite(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}
