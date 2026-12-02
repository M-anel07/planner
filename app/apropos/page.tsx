import Link from "next/link";
import PageHeader from "@/components/PageHeader";

const FEATURES = [
  ["Planning automatique", "Chaque tâche est estimée puis découpée en étapes, placées dans tes créneaux libres, autour de tes cours."],
  ["Jours de rendu et oraux", "Les échéances sont repérées en orange dans le planning, pour ne jamais les rater."],
  ["Quiz de révision", "Ajoute une évaluation et sa matière : entraîne-toi avec un quiz, sans IA pour le vocabulaire."],
  ["Dossiers", "Les fichiers et liens de chaque devoir au même endroit, rangés par matière. Google Drive est facultatif."],
  ["Plusieurs appareils", "Relie ton ordinateur et ton téléphone avec un QR code. Les données sont chiffrées."],
  ["Notes en vrac", "Colle une consigne dictée par un professeur : le formulaire se remplit, tu vérifies."],
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="À propos" />
      <p className="text-lg">
        <strong>Mon Agenda</strong> t&apos;aide à organiser ton travail : tu indiques ce que tu as à faire et pour quand, et
        l&apos;application trouve où le placer dans ta semaine.
      </p>

      <h2 className="mt-8 mb-2 font-semibold">Comment ça marche</h2>
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          <strong>Réglages</strong> : indique tes horaires de travail et connecte l&apos;agenda de tes cours.
        </li>
        <li>
          <strong>Tâches</strong> : touche <strong>+</strong>, donne un titre et une date.
        </li>
        <li>
          <strong>Planning</strong> et <strong>Semaine</strong> : suis tes sessions, touche « Fait » ou « Reporter ».
        </li>
      </ol>

      <h2 className="mt-8 mb-2 font-semibold">Ce que tu peux faire</h2>
      <dl className="space-y-3">
        {FEATURES.map(([title, text]) => (
          <div key={title}>
            <dt className="font-semibold">{title}</dt>
            <dd className="text-ardoise">{text}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-8 text-sm text-ardoise">
        Tes données restent dans ton navigateur.{" "}
        <Link href="/reglages/mentions" className="underline">
          Mentions légales et données
        </Link>
      </p>
    </div>
  );
}
