const MAX_CHUNKS = 30;
const CHUNK_DAYS = 364;

export interface TimeChunk {
  from: Date;
  to: Date;
}

export function yearChunks(createdAt: Date, now: Date): TimeChunk[] {
  if (Number.isNaN(createdAt.getTime()) || createdAt >= now) return [];
  const chunks: TimeChunk[] = [];
  let from = new Date(createdAt.getTime());
  while (from < now && chunks.length < MAX_CHUNKS) {
    const tentative = new Date(from.getTime());
    tentative.setUTCDate(tentative.getUTCDate() + CHUNK_DAYS);
    const to = tentative.getTime() < now.getTime() ? tentative : new Date(now.getTime());
    chunks.push({ from: new Date(from.getTime()), to });
    const next = new Date(to.getTime() + 1000);
    if (next.getTime() <= from.getTime()) break;
    from = next;
  }
  return chunks;
}

export function chunksReach(chunks: readonly TimeChunk[], now: Date): boolean {
  const last = chunks[chunks.length - 1];
  if (!last) return false;
  return last.to.getTime() >= now.getTime() - 1500;
}
