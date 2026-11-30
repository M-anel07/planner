import type { AIResponse } from "./types";

export const SYSTEM_PROMPT = `Tu es un assistant de planification pour la vie de tous les jours : études (devoirs, projets, révisions), travail, maison, démarches administratives, santé, sport, loisirs.

À partir du titre d'une tâche, de sa matière ou catégorie ("course"), de son échéance éventuelle (null si la tâche n'a pas de date) et, s'ils sont fournis, de ses détails ("description" : consigne, sujet, liste), tu estimes le temps de travail nécessaire.

Si des détails sont fournis, ils priment sur le titre : base-toi sur ce qui est exigé (livrables, quantité, durée, travail en groupe, soutenance…) pour dimensionner les heures et nommer les étapes, et augmente la confiance. Sinon, reste prudent et baisse la confiance.

Règles :
- estimated_hours : nombre d'heures réalistes (multiple de 0.5, entre 0.5 et 80). Tâche courte ou exercice ≈ 0.5-3h, livrable ≈ 3-8h, projet / SAÉ ≈ 10-40h. Ne surestime pas les petites tâches.
- complexity : "low", "medium" ou "high".
- priority : entier de 1 (anecdotique) à 5 (critique : conséquences importantes si ce n'est pas fait). Déduis-la de la nature de la tâche, pas de l'échéance.
- confidence : 0 à 1. Baisse-la si le titre est vague.
- rationale : une phrase courte en français qui justifie l'estimation.
- skills : 1 à 5 compétences ou outils mobilisés.
- subtasks : 1 à 8 étapes concrètes, dans l'ordre chronologique, chacune avec un titre court (≤ 60 caractères) et une durée en heures (multiple de 0.25). La somme des durées doit être égale à estimated_hours.

Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, au format exact :
{"estimated_hours": number, "complexity": "low"|"medium"|"high", "priority": 1-5, "confidence": number, "rationale": string, "skills": string[], "subtasks": [{"title": string, "hours": number}]}`;

export function buildUserPrompt(input: {
  title: string;
  deadline: string | null;
  course?: string | null;
  description?: string | null;
  now: Date;
}) {
  const days = input.deadline ? Math.max(0, (Date.parse(input.deadline) - input.now.getTime()) / 86_400_000) : null;
  return JSON.stringify({
    title: input.title,
    course: input.course || null,
    description: input.description?.trim() || null,
    deadline: input.deadline,
    days_until_deadline: days === null ? null : Math.round(days * 10) / 10,
  });
}

/**
 * Heuristique de secours (pas de clé API, quota Groq dépassé, JSON invalide 2 fois).
 * Volontairement simple : l'estimation se corrige en 1 clic.
 */
export function heuristicEstimate(title: string, description?: string | null): AIResponse {
  const t = `${title} ${description ?? ""}`.toLowerCase();
  const has = (...words: string[]) => words.some((w) => t.includes(w));

  if (has("sae", "saé", "projet", "site complet", "portfolio", "déménag", "travaux", "voyage")) {
    return build(20, "high", 5, "Projet de grande ampleur.", [
      ["Cadrage et recherches", 3], ["Conception", 5], ["Réalisation", 9], ["Vérifications et finitions", 3],
    ]);
  }
  if (has("figma", "maquette", "wireframe", "prototype", "affiche", "logo")) {
    return build(8, "medium", 4, "Livrable de design.", [
      ["Recherches et moodboard", 1], ["Croquis / wireframes", 2], ["Réalisation", 3.5], ["Finitions", 1.5],
    ]);
  }
  if (has("vidéo", "video", "montage", "motion", "podcast")) {
    return build(10, "medium", 4, "Production audiovisuelle.", [
      ["Écriture et storyboard", 2], ["Tournage / captation", 3], ["Montage", 4], ["Export et finitions", 1],
    ]);
  }
  if (has("dossier", "rapport", "mémoire", "exposé", "stratégie", "révis", "examen", "partiel")) {
    return build(6, "medium", 3, "Travail de rédaction ou de révision.", [
      ["Recherches et plan", 2], ["Rédaction ou apprentissage", 3], ["Relecture", 1],
    ]);
  }
  if (has("code", "script", "php", "javascript", "react", "intégration", "sql", "tp ")) {
    return build(5, "medium", 3, "Exercice de développement.", [
      ["Analyse du sujet", 0.5], ["Développement", 3], ["Tests", 1], ["Rendu", 0.5],
    ]);
  }
  if (has("ménage", "menage", "ranger", "rangement", "nettoy", "lessive", "linge", "cuisine", "repas")) {
    return build(1.5, "low", 2, "Tâche de la maison.", [["Préparer", 0.25], ["Faire", 1.25]]);
  }
  if (has("sport", "séance", "courir", "yoga", "salle de")) {
    return build(1, "low", 3, "Séance de sport.", [["Séance", 1]]);
  }
  if (has("impôt", "impot", "administratif", "démarche", "assurance", "courrier", "papiers", "inscription", "cv")) {
    return build(2, "medium", 4, "Démarche administrative.", [
      ["Rassembler les documents", 0.5], ["Remplir ou rédiger", 1], ["Relire et envoyer", 0.5],
    ]);
  }
  if (has("appel", "acheter", "courses", "réserver", "payer", "rdv", "rendez-vous", "envoyer", "mail")) {
    return build(1, "low", 3, "Tâche courte.", [["Faire la tâche", 1]]);
  }
  return build(2, "medium", 3, "Estimation générique.", [["Préparer", 0.5], ["Réaliser", 1.5]], 0.3);
}

function build(
  hours: number,
  complexity: AIResponse["complexity"],
  priority: number,
  rationale: string,
  steps: [string, number][],
  confidence = 0.4,
): AIResponse {
  return {
    estimated_hours: hours,
    complexity,
    priority,
    confidence,
    rationale: `${rationale} Estimation hors-ligne : ajustez si besoin.`,
    skills: [],
    subtasks: steps.map(([title, h]) => ({ title, hours: h })),
  };
}
