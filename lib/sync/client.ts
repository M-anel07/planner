/** Échanges avec le serveur de synchronisation. */
import type { AppState } from "../state";
import { decrypt, encrypt, type SyncKeys } from "./crypto";
import { canonical, merge, toSnapshot, type Snapshot } from "./merge";

async function failure(res: Response): Promise<Error> {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return new Error(body?.error ?? `Erreur ${res.status}`);
}

async function pull(keys: SyncKeys): Promise<{ version: number; snapshot: Snapshot } | null> {
  const res = await fetch(`/api/sync/${keys.id}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw await failure(res);
  const body = (await res.json()) as { version: number; data: string };
  return { version: body.version, snapshot: JSON.parse(await decrypt(keys.key, body.data)) as Snapshot };
}

/**
 * Un aller-retour complet : lire, fusionner dans l'appareil, renvoyer si besoin.
 * @param apply fusionne dans l'état courant et renvoie le nouvel état.
 * @returns false si le code ne correspond à aucune donnée et que `create` est désactivé.
 */
export async function syncOnce(
  keys: SyncKeys,
  apply: (merger: (s: AppState) => AppState) => AppState,
  create = true,
): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const remote = await pull(keys);
    if (!remote && !create) return false;
    const state = apply((s) => (remote ? merge(s, remote.snapshot) : s));
    const mine = canonical(toSnapshot(state));
    if (remote && mine === canonical(remote.snapshot)) return true;

    const res = await fetch(`/api/sync/${keys.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: remote?.version ?? 0, data: await encrypt(keys.key, mine) }),
    });
    if (res.ok) return true;
    if (res.status !== 409) throw await failure(res); // 409 : l'autre appareil a écrit entre-temps
  }
  throw new Error("Synchronisation interrompue, nouvel essai bientôt.");
}

export async function deleteRemote(keys: SyncKeys): Promise<void> {
  const res = await fetch(`/api/sync/${keys.id}`, { method: "DELETE" });
  if (!res.ok) throw await failure(res);
}
