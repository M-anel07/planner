# Mon Agenda

Agenda pour l'école et le reste : on saisit une tâche et son échéance, le temps nécessaire est estimé (Groq / GPT-OSS 120B), découpé en étapes et placé dans le temps libre, autour des cours et rendez-vous. Application web pour téléphone et ordinateur, synchronisés.

## Démarrer

```bash
npm install
cp .env.example .env.local   # puis colle ta clé gratuite https://console.groq.com/keys
npm run dev                  # http://localhost:3000
npm test
```

Sans clé Groq, une estimation locale simple prend le relais.

## Pages

| Page | Contenu |
|---|---|
| Aujourd'hui | Cours, rendez-vous et sessions du jour (« Fait » / « Reporter ») |
| Semaine | Calendrier (un jour à la fois sur téléphone) |
| Tâches | Liste et ajout (bouton +) : date, mois ou sans date ; étapes, consigne (texte ou PDF) |
| Semaine → + | Ajouter un événement (une fois ou chaque semaine) |
| Réglages | Horaires de travail, agendas (noms raccourcis ou choisis, retrait), synchronisation, mentions légales |

## Mettre en ligne (Vercel)

1. Importer le dépôt dans Vercel.
2. Ajouter une base Redis **Upstash** (gratuite). Elle est **obligatoire** en ligne pour la synchronisation et le calendrier du téléphone, et sert à compter les requêtes.
3. Variables d'environnement : `GROQ_API_KEY`, celles d'Upstash, et au besoin `AI_DAILY_LIMIT` (voir `.env.example`).

Sur iPhone : ouvrir le site dans Safari, Partager, « Sur l'écran d'accueil », puis saisir le code de synchronisation **dans l'app installée** (son stockage est séparé de celui de Safari).

## Synchronisation

Un code aléatoire de 20 caractères est créé sur un appareil et saisi sur les autres. Les données sont chiffrées dans le navigateur (AES-GCM) : le serveur ne stocke qu'un contenu illisible. La fusion se fait tâche par tâche (la modification la plus récente gagne) ; les réglages forment un seul bloc. Les sessions prévues sont recalculées sur chaque appareil. Nécessite HTTPS (ou `localhost`).

## Site public

- Aucun compte : chaque visiteur a ses propres données dans son navigateur.
- Limites par adresse IP : 30 estimations IA par heure (au-delà : estimation locale), lecture d'agendas, PDF et synchronisation limitées ; plafond quotidien global `AI_DAILY_LIMIT`.
- La page Réglages → Légal contient les mentions légales (éditeur non professionnel anonyme, hébergeur Vercel) et l'usage des données. Variable facultative `NEXT_PUBLIC_CONTACT_EMAIL` : adresse de contact affichée.

## Code

| Dossier | Rôle |
|---|---|
| `app/` | Pages et routes d'API |
| `components/` | Navigation, liste du jour, grille de la semaine |
| `lib/scheduler.ts`, `lib/planner.ts` | Moteur de planification |
| `lib/store.tsx`, `lib/state.ts` | Données et actions |
| `lib/sync/` | Chiffrement, fusion, échanges |
| `lib/server/` | Stockage et limites de requêtes |
| `lib/ics.ts`, `lib/calendars.ts` | Agendas iCalendar |

`docs/CAHIER_DES_CHARGES.md` décrit la première version (MMI Planner) et n'est plus à jour.
