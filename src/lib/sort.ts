import type { PhotoItem, SortMode } from '../types';

export function sortItems(items: PhotoItem[], mode: SortMode): PhotoItem[] {
  if (mode === 'quality') return [...items].sort(byQuality);
  if (mode === 'random') return shuffle([...items]);
  return variety(items);
}

function byQuality(a: PhotoItem, b: PhotoItem): number {
  return b.score - a.score || a.tier - b.tier;
}

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function variety(items: PhotoItem[]): PhotoItem[] {
  const tiers = new Map<number, PhotoItem[]>();
  for (const item of items) {
    const list = tiers.get(item.tier) ?? [];
    list.push(item);
    tiers.set(item.tier, list);
  }

  const ordered = [...tiers.keys()].sort((a, b) => a - b);
  for (const tier of ordered) tiers.get(tier)!.sort(byQuality);

  const out: PhotoItem[] = [];
  let remaining = items.length;
  while (remaining > 0) {
    for (const tier of ordered) {
      const list = tiers.get(tier)!;
      const next = list.shift();
      if (next) {
        out.push(next);
        remaining -= 1;
      }
    }
  }
  return out;
}
