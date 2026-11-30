const ITEMS = [
  {
    title: "Sur ton appareil",
    text: "Tes tâches et réglages sont enregistrés dans le navigateur. Aucun compte, aucune publicité, aucun suivi.",
  },
  {
    title: "Estimation du temps",
    text: "Le titre, la catégorie, l'échéance et les détails d'une tâche sont envoyés au service d'intelligence artificielle Groq. N'y mets pas d'informations sensibles.",
  },
  {
    title: "Agendas et PDF",
    text: "Le serveur du site lit tes liens d'agenda et tes PDF pour les transmettre à ton appareil, sans les enregistrer.",
  },
  {
    title: "Synchronisation",
    text: "Facultative. Les données sont chiffrées sur ton appareil avant l'envoi : le serveur ne peut pas les lire. Elles sont effacées après un an sans modification.",
  },
  {
    title: "Calendrier du téléphone",
    text: "Facultatif. Les titres de tes sessions et échéances sont enregistrés en clair sur le serveur, lisibles par toute personne ayant le lien d'abonnement.",
  },
];

export default function PrivacyPage() {
  return (
    <dl className="space-y-6">
      {ITEMS.map((i) => (
        <div key={i.title}>
          <dt className="font-semibold">{i.title}</dt>
          <dd className="mt-1 text-doux">{i.text}</dd>
        </div>
      ))}
    </dl>
  );
}
