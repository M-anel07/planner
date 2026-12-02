/**
 * Google Drive, directement depuis le navigateur (Google Identity Services + API Drive v3).
 *
 * Autorisation demandée : `drive.file`, la plus restreinte — l'app n'accède qu'aux fichiers et
 * dossiers qu'elle a elle-même créés. Le jeton reste en mémoire (une heure), jamais enregistré.
 * Nécessite NEXT_PUBLIC_GOOGLE_CLIENT_ID.
 */
const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
export const driveEnabled = Boolean(CLIENT_ID);

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: () => void;
          }): { requestAccessToken(): void };
        };
      };
    };
  }
}

/** Charge le script de Google à l'avance : la fenêtre de connexion doit s'ouvrir dès le clic. */
export function preloadGoogle(): void {
  if (!driveEnabled || document.getElementById("google-identity")) return;
  const script = document.createElement("script");
  script.id = "google-identity";
  script.src = "https://accounts.google.com/gsi/client";
  script.async = true;
  script.onerror = () => script.remove();
  document.head.appendChild(script);
}

let cached: { token: string; until: number } | null = null;

/** Connexion encore valide, sans rien demander. */
export function peekToken(): string | null {
  return cached && cached.until > Date.now() ? cached.token : null;
}

/** À appeler directement dans un clic, avant tout autre `await`. */
export function requestToken(): Promise<string> {
  if (cached && cached.until > Date.now()) return Promise.resolve(cached.token);
  const oauth = window.google?.accounts.oauth2;
  if (!CLIENT_ID || !oauth) {
    preloadGoogle();
    return Promise.reject(new Error("Google n'est pas encore prêt. Réessaie dans un instant."));
  }
  return new Promise((resolve, reject) => {
    const refused = () => reject(new Error("Connexion à Google annulée."));
    oauth
      .initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPE,
        error_callback: refused,
        callback: (r) => {
          if (!r.access_token) return refused();
          cached = { token: r.access_token, until: Date.now() + ((r.expires_in ?? 3600) - 60) * 1000 };
          resolve(r.access_token);
        },
      })
      .requestAccessToken();
  });
}

async function call(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (res.status === 401) cached = null;
  if (!res.ok) throw new Error(`Google Drive a refusé la demande (${res.status}).`);
  return res;
}

const quote = (text: string) => text.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

export interface DriveItem {
  id: string;
  url: string;
}

/** Crée (ou retrouve) l'enchaînement de dossiers et renvoie le dernier. */
export async function ensureFolder(token: string, path: string[]): Promise<DriveItem> {
  let parent = "root";
  let folder: DriveItem = { id: parent, url: "" };
  for (const name of path) {
    const query = `name='${quote(name)}' and mimeType='${FOLDER}' and '${parent}' in parents and trashed=false`;
    const found = (await (
      await call(token, `${API}?q=${encodeURIComponent(query)}&fields=files(id,webViewLink)&pageSize=1`)
    ).json()) as { files: { id: string; webViewLink: string }[] };
    let item = found.files[0];
    if (!item) {
      item = await (
        await call(token, `${API}?fields=id,webViewLink`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }),
        })
      ).json();
    }
    parent = item.id;
    folder = { id: item.id, url: item.webViewLink };
  }
  return folder;
}

/** Envoi « reprenable » : accepte aussi les gros fichiers. */
export async function uploadFile(token: string, folderId: string, file: File): Promise<DriveItem> {
  const start = await call(token, `${UPLOAD}?uploadType=resumable&fields=id,webViewLink`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({ name: file.name, parents: [folderId] }),
  });
  const session = start.headers.get("location");
  if (!session) throw new Error("Google Drive n'a pas ouvert l'envoi.");
  const done = (await (await call(token, session, { method: "PUT", body: file })).json()) as {
    id: string;
    webViewLink: string;
  };
  return { id: done.id, url: done.webViewLink };
}
