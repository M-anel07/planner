# MMI Planner — Cahier des charges fonctionnel & architecture technique

> Application web/mobile (PWA) de gestion de devoirs pour étudiants en BUT MMI.
> Principe : **l'étudiant saisit 2 champs, l'IA estime, l'algorithme planifie.**

---

## 1. Objectifs et périmètre

| Objectif | Mesure de succès |
|---|---|
| Saisie d'un devoir en moins de 10 s | 2 champs obligatoires, ajout au clavier (Entrée) |
| Estimation de charge sans effort | Réponse IA < 3 s, correction en 1 clic |
| Planning réaliste généré automatiquement | 0 placement hors créneau libre, 0 placement dans les 12 h avant la deadline |
| Rattrapage d'une session manquée | 1 clic sur « Recalculer », diff lisible |

Hors périmètre V1 : collaboration en groupe, synchronisation Google Calendar / ENT, notifications push (prévues en V2).

**Rôles** : un seul, l'étudiant. Les données sont strictement personnelles.

---

## 2. Spécifications fonctionnelles

### F1 — Saisie ultra-rapide
- **Champs obligatoires** : titre / description (2–200 caractères), date + heure de rendu (future).
- **Champ optionnel** rétractable : matière / UE (aide l'IA à contextualiser).
- Après envoi, le formulaire est **vidé immédiatement** et reprend le focus : l'étudiant peut enchaîner plusieurs devoirs pendant que l'IA analyse (ligne « L'IA estime « … » » avec loader, pas d'écran bloquant).
- Si l'IA est indisponible (pas de clé, quota, JSON invalide 2 fois), une **heuristique locale** par mots-clés prend le relais : l'ajout ne doit jamais échouer pour une raison IA. La confiance affichée est alors basse (0,3–0,4).

### F2 — Estimation et tri intelligent
L'IA déduit, à partir du titre et du contexte MMI :

| Champ | Type | Rôle |
|---|---|---|
| `estimated_hours` | nombre (0,5–80) | charge de travail personnelle |
| `complexity` | `low` \| `medium` \| `high` | affichage |
| `priority` | entier 1–5 | priorité **implicite** (type de livrable, pas la date) |
| `confidence` | 0–1 | affichée ; < 0,5 = titre trop vague |
| `subtasks` | 2–8 étapes ordonnées | découpage réaliste (Zoning → UI → Prototypage) |

**Score d'Urgence** (0–100), recalculé à chaque ouverture et chaque minute :

```
pression  = heures_restantes / heures_libres_avant_deadline     (plafonnée à 1,5)
proximité = clamp(1 − jours_restants / 14, 0, 1)
priorité  = (priority_ia − 1) / 4
score     = round(100 × (0,55 × pression/1,5 + 0,30 × proximité + 0,15 × priorité))
feasible  = heures_restantes ≤ heures_libres_avant_deadline
```

- `heures_restantes` = heures effectives − heures des sessions marquées faites.
- `heures_libres_avant_deadline` = disponibilités − exceptions, entre maintenant et (deadline − 12 h).
- Badge : 🔴 ≥ 75 · 🟠 50–74 · 🟢 < 50.
- La liste des devoirs est triée par score décroissant, puis deadline.

**Correction 1-clic** : boutons `−30 %` / `+30 %` (arrondi à la demi-heure, minimum 0,5 h) et « Revenir à l'IA ». La correction est stockée dans `user_hours` (l'estimation IA est conservée dans `ai_hours`), les sous-tâches sont redimensionnées proportionnellement et le planning est régénéré.

**Alerte** « Planning infaisable » si la formule *ou* le placement réel (qui tient compte des autres devoirs) échoue.

### F3 — Planification et time-blocking automatique
- **Disponibilités** récurrentes par jour de semaine (`lundi 18:00–20:00`), avec presets (« Soirs 18h–20h », « Week-end »). Exceptions ponctuelles prévues dans le modèle.
- **Moteur déterministe** (`lib/scheduler.ts`, aucune IA → résultat reproductible, testable, instantané) :
  1. Devoirs triés par `urgency_score` décroissant, puis deadline la plus proche.
  2. Sous-tâches placées dans l'ordre `position`, chaque étape après la précédente.
  3. Sessions de **2 h maximum** ; une plage libre plus longue est découpée avec 15 min de pause. Une sous-tâche ≤ 2 h n'est jamais fragmentée (1,5 h → un bloc de 1,5 h).
  4. **Marge de 12 h** : rien n'est planifié dans les 12 h précédant la deadline.
  5. **Lissage** : plafond quotidien par devoir = ⌈heures / jours disponibles⌉ (à la demi-heure). Si le lissage ne suffit pas, 2ᵉ passe sans plafond.
  6. Blocs `done` et blocs épinglés (`locked`) **conservés** ; tout le reste est régénéré.
  7. Sortie : blocs, `hasConflicts`, liste des devoirs infaisables avec les heures non placées.
- **Sur le calendrier** : clic sur une session → « Fait ✓ », « Sauter ✗ », « Épingler », « Annuler ».
- **Session sautée** → bandeau « Planning déséquilibré — N session(s) manquée(s) » + bouton **↻ Recalculer le planning** → pop-up : « X sessions déplacées, Y deadline(s) en danger ».
- Marquer fait/sauté **ne replanifie pas automatiquement** (l'étudiant garde la main) ; ajouter / corriger / supprimer un devoir ou changer ses disponibilités replanifie automatiquement.

### Exigences non fonctionnelles
- Mobile-first, utilisable à 360 px (calendrier défilable horizontalement).
- Accessibilité : navigation clavier, `aria-*` sur dialogues et alertes, contrastes AA.
- Clé API uniquement côté serveur (jamais exposée au navigateur).
- RGPD : données minimales (pas de nom requis), suppression d'un devoir = suppression en cascade.

---

## 3. Contrat avec l'API IA

### Appel (Groq, mode JSON)

```json
{
  "model": "openai/gpt-oss-120b",
  "temperature": 0.2,
  "max_tokens": 2000,
  "response_format": { "type": "json_object" },
  "messages": [
    { "role": "system", "content": "<SYSTEM_PROMPT — voir lib/ai-prompt.ts>" },
    { "role": "user", "content": "{\"title\":\"Maquette Figma E-commerce\",\"course\":\"UX/UI Design\",\"deadline\":\"2026-11-20T23:59:00+01:00\",\"days_until_deadline\":10.3}" }
  ]
}
```

### System Prompt (résumé — texte complet dans `lib/ai-prompt.ts`)
> Tu es un assistant de planification pour des étudiants en BUT MMI […] domaines : design UI/UX, dev web, audiovisuel, communication, gestion de projet, systèmes. Estime pour un étudiant de niveau moyen. `estimated_hours` multiple de 0,5 ; exercice ≈ 1–3 h, TP ≈ 3–8 h, projet/SAÉ ≈ 10–40 h. `priority` 1–5 selon le type de livrable, pas la deadline. `subtasks` : 2 à 8 étapes chronologiques dont la somme = `estimated_hours`. Réponds UNIQUEMENT avec un objet JSON au format exact […].

### Sortie attendue (validée par `AIResponseSchema`)

```json
{
  "estimated_hours": 10,
  "complexity": "medium",
  "priority": 4,
  "confidence": 0.75,
  "rationale": "Maquette multi-écrans (accueil, listing, fiche produit, panier) avec prototype : livrable noté classique de BUT MMI.",
  "skills": ["Figma", "UI design", "Prototypage", "Design system"],
  "subtasks": [
    { "title": "Benchmark & moodboard", "hours": 1.5 },
    { "title": "Zoning & wireframes", "hours": 2 },
    { "title": "Design system (couleurs, typo, composants)", "hours": 1.5 },
    { "title": "UI des écrans principaux", "hours": 3.5 },
    { "title": "Prototypage & interactions", "hours": 1.5 }
  ]
}
```

### Garde-fous côté serveur
1. `JSON.parse` + validation Zod. En cas d'échec : **1 nouvel essai** en renvoyant les erreurs au modèle.
2. Échec définitif, timeout (8 s) ou clé absente → heuristique locale (`source: "fallback"`).
3. **Normalisation** : les sous-tâches sont redimensionnées pour que leur somme = `estimated_hours`, arrondies au quart d'heure (reliquat absorbé par la plus grosse).
4. `priority` coercée (`"3"`, `3.0` → `3`).

### Réponse de `POST /api/assignments`

```json
{
  "assignment": {
    "id": "9e99c1ee-…", "title": "Maquette Figma E-commerce", "course": "UX/UI Design",
    "deadline": "2026-11-20T22:59:00.000Z", "status": "todo",
    "ai_hours": 10, "user_hours": null, "complexity": "medium", "priority": 4,
    "confidence": 0.75, "ai_rationale": "…", "urgency_score": 41, "feasible": true,
    "created_at": "2026-11-10T13:56:39.612Z"
  },
  "tasks": [ { "id": "…", "assignment_id": "9e99c1ee-…", "position": 1, "title": "Benchmark & moodboard", "hours": 1.5, "status": "todo" } ],
  "skills": ["Figma", "UI design"],
  "source": "ai"
}
```

---

## 4. Modèle de données

Le MVP stocke l'état dans `localStorage` (aucun compte requis). Schéma cible PostgreSQL (Supabase) pour la V2 :

```sql
create type complexity       as enum ('low', 'medium', 'high');
create type assignment_state as enum ('todo', 'in_progress', 'done');
create type block_state      as enum ('planned', 'done', 'skipped');

create table assignments (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  title          text not null check (char_length(title) between 2 and 200),
  course         text,
  deadline       timestamptz not null,
  status         assignment_state not null default 'todo',
  ai_hours       numeric(5,2) not null check (ai_hours > 0),
  user_hours     numeric(5,2) check (user_hours > 0),        -- correction 1-clic
  complexity     complexity not null,
  priority       smallint not null check (priority between 1 and 5),
  confidence     numeric(3,2) not null check (confidence between 0 and 1),
  ai_rationale   text not null default '',
  urgency_score  smallint not null default 0 check (urgency_score between 0 and 100),
  feasible       boolean not null default true,
  created_at     timestamptz not null default now()
);
create index on assignments (user_id, status, deadline);

create table tasks (
  id             uuid primary key default gen_random_uuid(),
  assignment_id  uuid not null references assignments(id) on delete cascade,
  position       smallint not null check (position >= 1),
  title          text not null,
  hours          numeric(5,2) not null check (hours > 0),
  status         assignment_state not null default 'todo',
  unique (assignment_id, position)
);

create table time_blocks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  task_id    uuid not null references tasks(id) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null check (ends_at > starts_at),
  status     block_state not null default 'planned',
  locked     boolean not null default false
);
create index on time_blocks (user_id, starts_at);

create table availability_rules (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  weekday     smallint not null check (weekday between 1 and 7),   -- 1 = lundi (ISO)
  start_time  time not null,
  end_time    time not null check (end_time > start_time),
  timezone    text not null default 'Europe/Paris'
);

create table availability_exceptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null check (ends_at > starts_at),
  reason     text
);

-- RLS : chaque étudiant ne voit que ses lignes
alter table assignments enable row level security;
create policy own on assignments using (user_id = auth.uid()) with check (user_id = auth.uid());
-- (idem time_blocks, availability_*, et tasks via une jointure sur assignments)
```

```mermaid
erDiagram
  USER ||--o{ ASSIGNMENT : possede
  USER ||--o{ AVAILABILITY_RULE : declare
  USER ||--o{ AVAILABILITY_EXCEPTION : declare
  ASSIGNMENT ||--|{ TASK : "se decoupe en"
  TASK ||--o{ TIME_BLOCK : "planifiee dans"
```

Les schémas Zod équivalents sont dans `lib/types.ts` (source de vérité côté code).

---

## 5. Stack technique

| Couche | Choix | Pourquoi |
|---|---|---|
| Front | **Next.js 15 (App Router) + React 19 + TypeScript** | Un seul projet front + API, déploiement Vercel gratuit |
| UI | **Tailwind CSS 4 + lucide-react** | Rapide, mobile-first, pas de design system à maintenir |
| Validation | **Zod** | Mêmes schémas pour l'API, l'IA et le front |
| IA | **Groq (`groq-sdk`) — `openai/gpt-oss-120b`**, mode JSON | Gratuit, latence < 1 s, JSON fiable ; repli heuristique |
| Planification | **TypeScript pur** (`lib/scheduler.ts`) | Déterministe, testable, exécutable client ou serveur |
| Persistance | MVP : `localStorage` → V2 : **Supabase** (Postgres + Auth + RLS) | Démarrage sans backend, migration simple |
| Tests | `node:test` + `tsx` | Zéro dépendance de test |
| Mobile | PWA (manifest + service worker) en V2 | Installable sans store |

```
Navigateur (React)                         Serveur Next.js                  Groq
┌──────────────────────────┐   POST       ┌─────────────────────────┐      ┌──────────┐
│ QuickAddForm             │ ───────────► │ /api/assignments        │ ───► │ GPT-OSS  │
│ AssignmentCard           │ ◄─────────── │  Zod → normalise →      │ ◄─── │ JSON mode│
│ ScheduleView             │  devoir +    │  urgence                │      └──────────┘
│ RecalculateBanner        │  sous-tâches └─────────────────────────┘
│   └─ lib/planner.ts ─► lib/scheduler.ts (local, instantané)
│ localStorage (MVP)       │
└──────────────────────────┘
```

---

## 6. Parcours utilisateur

### 6.1 Saisie rapide

```mermaid
sequenceDiagram
  actor E as Étudiant
  participant UI as QuickAddForm
  participant API as /api/assignments
  participant IA as Groq
  participant S as scheduler

  E->>UI: « Script Bash » + vendredi 23:59 + Entrée
  UI-->>E: champ vidé, ligne « L'IA estime… »
  UI->>API: { title, deadline, availability, tz }
  API->>IA: system + user prompt (JSON mode)
  IA-->>API: { estimated_hours: 4, subtasks: [...] }
  API->>API: Zod, normalisation, score d'urgence
  API-->>UI: devoir + sous-tâches
  UI->>S: replan(tous les devoirs)
  S-->>UI: blocs dans les créneaux libres
  UI-->>E: carte 🟠 62 · 4 h + sessions sur le calendrier
  E->>UI: « +30 % » (trouve l'estimation trop courte)
  UI->>S: replan
  UI-->>E: 5 h, planning mis à jour
```

### 6.2 Session manquée → recalcul

```mermaid
flowchart LR
  A[Mardi 18h : session « UI » prévue] --> B{Clic sur le bloc}
  B -->|Fait ✓| C[Bloc vert barré · progression +2 h]
  B -->|Sauter ✗| D[Bloc grisé · bandeau orange<br/>« Planning déséquilibré — 1 session manquée »]
  D --> E[↻ Recalculer le planning]
  E --> F[Blocs faits + épinglés figés<br/>reste redistribué avant deadline − 12 h]
  F --> G{Tout tient ?}
  G -->|oui| H[Pop-up : « 3 sessions déplacées, 0 deadline en danger »]
  G -->|non| I[Pop-up : « 1 deadline en danger »<br/>+ alerte Planning infaisable sur la carte]
```

---

## 7. Limites connues et évolutions

- **Fuseau horaire** : le moteur utilise un décalage fixe (celui du client). Au passage heure d'été/hiver, les sessions situées après la bascule sont décalées d'1 h jusqu'au prochain recalcul. V2 : planifier avec un fuseau IANA (`Temporal` / `date-fns-tz`).
- **Sessions passées non marquées** : au recalcul, une session `planned` dont l'heure est passée est considérée comme non faite et replanifiée.
- **V2** : comptes Supabase, exceptions éditables dans l'UI (soirée, job), notifications de début de session, export `.ics`, apprentissage des corrections (si l'étudiant fait souvent +30 % sur la vidéo, l'IA reçoit ce biais en contexte).
