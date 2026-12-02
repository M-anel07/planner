/**
 * Fichiers déposés dans l'application, gardés sur l'appareil (IndexedDB).
 * Ils ne passent par aucun serveur : ils ne sont donc ni synchronisés, ni sauvegardés.
 */
const DB_NAME = "agenda-files";
const STORE = "files";

/** Taille maximale d'un fichier. */
export const MAX_LOCAL_FILE = 25 * 1024 * 1024;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("Ce navigateur ne peut pas enregistrer de fichiers."));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Le stockage des fichiers est indisponible (navigation privée ?)."));
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(new Error("Enregistrement impossible (espace insuffisant ?)."));
      tx.onabort = tx.onerror;
    });
  } finally {
    db.close();
  }
}

export const saveLocalFile = (id: string, file: Blob) => run("readwrite", (s) => s.put(file, id)).then(() => undefined);

export async function readLocalFile(id: string): Promise<Blob | null> {
  return ((await run("readonly", (s) => s.get(id))) as Blob | undefined) ?? null;
}

export async function removeLocalFiles(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await open();
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      for (const id of ids) tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve(); // rien à retirer : sans importance
    });
  } finally {
    db.close();
  }
}

/** Ouvre un fichier dans un nouvel onglet. Renvoie false s'il n'est pas sur cet appareil. */
export async function openLocalFile(id: string, name: string): Promise<boolean> {
  const blob = await readLocalFile(id).catch(() => null);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
