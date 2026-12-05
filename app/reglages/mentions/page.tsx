/** Adresse de contact facultative, définie à la mise en ligne. */
const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

const SECTIONS: { title: string; paragraphs: string[] }[] = [
  {
    title: "Éditeur",
    paragraphs: [
      "Ce site est édité à titre non professionnel par un particulier. Conformément à l'article 1-1 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique, l'éditeur préserve son anonymat ; ses éléments d'identification sont communiqués à l'hébergeur.",
    ],
  },
  {
    title: "Hébergeur",
    paragraphs: ["Vercel Inc., 440 N Barranca Avenue #4133, Covina, CA 91723, États-Unis. vercel.com"],
  },
  {
    title: "Données sur ton appareil",
    paragraphs: [
      "Tes tâches, événements et réglages sont enregistrés dans le navigateur. Le site n'a ni compte, ni publicité. Une mesure d'audience (Google Analytics) n'est activée qu'avec ton accord, voir Cookies.",
    ],
  },
  {
    title: "Données envoyées au serveur",
    paragraphs: [
      "Estimation du temps et quiz : le titre, la matière, l'échéance et la consigne ou le contenu à réviser d'une tâche sont transmis au service d'intelligence artificielle Groq (États-Unis). N'y mets pas d'informations sensibles.",
      "Agendas et PDF : le serveur lit tes liens d'agenda et tes PDF pour les transmettre à ton appareil, sans les enregistrer.",
      "Synchronisation (facultative) : les données sont chiffrées sur ton appareil avant l'envoi et stockées chez Upstash. Le serveur ne peut pas les lire. Elles sont effacées après un an sans modification.",
      "Google Drive (facultatif) : le script de Google n'est chargé qu'après ton accord, au moment de te connecter. Les fichiers vont directement de ton navigateur à ton compte Google. Le site n'accède qu'aux fichiers et dossiers qu'il a créés ; seuls leurs liens sont enregistrés avec tes tâches.",
      "Fichiers ajoutés dans l'application : ils restent dans le stockage de ton navigateur, sur cet appareil, et ne sont envoyés nulle part.",
      "Calendrier du téléphone (facultatif) : les titres des sessions et des échéances sont enregistrés en clair, lisibles par toute personne ayant le lien d'abonnement, et effacés après 180 jours sans mise à jour.",
      "Protection du service : l'adresse IP sert à limiter le nombre de demandes, pendant une heure au plus.",
    ],
  },
  {
    title: "Cookies",
    paragraphs: [
      "Ce site n'utilise aucun traceur publicitaire. Ses données sont dans le stockage local du navigateur, nécessaire à son fonctionnement. Si tu te connectes à Google Drive, Google peut utiliser ses propres cookies dans sa fenêtre de connexion.",
      "Mesure d'audience (facultative) : si tu cliques sur Accepter dans le bandeau, Google Analytics (Google LLC, États-Unis) dépose des cookies et collecte des données de navigation (pages vues, appareil, localisation approximative, adresse IP) pour produire des statistiques. Si tu refuses, rien n'est chargé ni déposé. Ton choix est mémorisé dans le stockage local du navigateur ; efface les données du site pour être consulté de nouveau.",
    ],
  },
  {
    title: "Tes droits",
    paragraphs: [
      "Tu peux effacer la copie synchronisée (Réglages, Synchro) et désactiver le calendrier du téléphone (Réglages, Agendas) à tout moment. Effacer les données du site dans ton navigateur supprime le reste.",
      "Le règlement européen sur la protection des données (RGPD) te donne un droit d'accès, de rectification, d'effacement et d'opposition. Tu peux aussi saisir la CNIL (cnil.fr).",
    ],
  },
];

export default function LegalPage() {
  return (
    <div className="space-y-6">
      {SECTIONS.map((s) => (
        <section key={s.title}>
          <h2 className="font-semibold">{s.title}</h2>
          {s.paragraphs.map((p) => (
            <p key={p} className="mt-1 text-ardoise">
              {p}
            </p>
          ))}
        </section>
      ))}
      {CONTACT && (
        <section>
          <h2 className="font-semibold">Contact</h2>
          <p className="mt-1 text-ardoise">
            <a className="underline" href={`mailto:${CONTACT}`}>
              {CONTACT}
            </a>
          </p>
        </section>
      )}
    </div>
  );
}
