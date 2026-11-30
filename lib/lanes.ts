/** Répartit en colonnes les événements qui se chevauchent, pour qu'aucun n'en cache un autre. */
export function inLanes<T extends { starts_at: string; ends_at: string }>(
  items: T[],
): { item: T; lane: number; lanes: number }[] {
  const sorted = [...items].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const out: { item: T; lane: number; lanes: number }[] = [];
  let group: typeof out = [];
  /** Fin du dernier événement de chaque colonne, dans le groupe en cours. */
  let ends: number[] = [];

  const close = () => {
    for (const entry of group) entry.lanes = ends.length;
    out.push(...group);
    group = [];
    ends = [];
  };

  for (const item of sorted) {
    const start = Date.parse(item.starts_at);
    if (ends.every((end) => end <= start)) close();
    const free = ends.findIndex((end) => end <= start);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = Date.parse(item.ends_at);
    group.push({ item, lane, lanes: 1 });
  }
  close();
  return out;
}
