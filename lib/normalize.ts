/** Granularité de planification : le quart d'heure. */
export const QUARTER = 0.25;

export const roundToQuarter = (h: number) => Math.round(h / QUARTER) * QUARTER;

/**
 * Redimensionne des durées pour que leur somme soit exactement `target`,
 * arrondies au quart d'heure, avec un minimum de 0.25h par élément.
 * Le reliquat d'arrondi est absorbé par le plus gros élément.
 */
export function normalizeHours<T extends { hours: number }>(items: T[], target: number): T[] {
  if (items.length === 0) return [];
  const goal = Math.max(roundToQuarter(target), QUARTER * items.length);
  const sum = items.reduce((s, i) => s + Math.max(0, i.hours), 0);

  const scaled = items.map((item) => {
    const share = sum > 0 ? Math.max(0, item.hours) / sum : 1 / items.length;
    return { ...item, hours: Math.max(QUARTER, roundToQuarter(share * goal)) };
  });

  let diff = roundToQuarter(goal - scaled.reduce((s, i) => s + i.hours, 0));
  // Corrige le reliquat par pas d'un quart d'heure, sur le plus gros élément ajustable.
  while (Math.abs(diff) >= QUARTER / 2) {
    const step = diff > 0 ? QUARTER : -QUARTER;
    const candidates = scaled
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => step > 0 || item.hours > QUARTER)
      .sort((a, b) => b.item.hours - a.item.hours);
    if (candidates.length === 0) break;
    const { idx } = candidates[0];
    scaled[idx] = { ...scaled[idx], hours: scaled[idx].hours + step };
    diff -= step;
  }
  return scaled;
}
