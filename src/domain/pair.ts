export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function pickPair<T>(items: readonly T[], rng: () => number): [T, T] {
  if (items.length < 2) {
    throw new Error("Need at least two profiles.");
  }
  const first = Math.min(items.length - 1, Math.max(0, Math.floor(rng() * items.length)));
  const span = items.length - 1;
  const rawSecond = Math.min(span - 1, Math.max(0, Math.floor(rng() * span)));
  const second = rawSecond >= first ? rawSecond + 1 : rawSecond;
  const left = items[first];
  const right = items[second];
  if (left === undefined || right === undefined) {
    throw new Error("Need at least two profiles.");
  }
  return [left, right];
}
