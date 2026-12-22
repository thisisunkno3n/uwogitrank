"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Public API responses kept in memory across client navigations. A screen draws what is here on
 * its first frame and refreshes in the background, so only the first visit ever shows a skeleton.
 */
export interface Resource<T> {
  data: T | null;
  /** The last refresh failed. `data` may still hold the copy from before it. */
  error: unknown;
}

interface Entry {
  snapshot: Resource<unknown>;
  fetchedAt: number;
  pending: Promise<unknown> | null;
  fetcher: (() => Promise<unknown>) | null;
  listeners: Set<() => void>;
}

/** Matches the CDN lifetime: asking sooner would return the same body. */
export const FRESH_MS = 30_000;

const EMPTY: Resource<never> = { data: null, error: null };
const entries = new Map<string, Entry>();

function entryOf(key: string): Entry {
  let entry = entries.get(key);
  if (!entry) {
    entry = { snapshot: EMPTY, fetchedAt: 0, pending: null, fetcher: null, listeners: new Set() };
    entries.set(key, entry);
  }
  return entry;
}

function publish(entry: Entry, snapshot: Resource<unknown>) {
  entry.snapshot = snapshot;
  for (const listener of entry.listeners) listener();
}

export function peek<T>(key: string): T | null {
  return (entries.get(key)?.snapshot.data ?? null) as T | null;
}

/** Fetch unless a fresh copy or the same request is already here. Failures land in the snapshot. */
export async function load<T>(key: string, fetcher: () => Promise<T>, maxAge = FRESH_MS): Promise<void> {
  const entry = entryOf(key);
  entry.fetcher = fetcher;
  if (!entry.pending) {
    if (entry.snapshot.data !== null && Date.now() - entry.fetchedAt < maxAge) return;
    const request: Promise<void> = fetcher().then(
      (data) => {
        // `expireAll` ran since this was sent, so it may predate the change.
        if (entry.pending !== request) return;
        entry.pending = null;
        entry.fetchedAt = Date.now();
        publish(entry, { data, error: null });
      },
      (error: unknown) => {
        if (entry.pending !== request) return;
        entry.pending = null;
        publish(entry, { data: entry.snapshot.data, error });
      },
    );
    entry.pending = request;
    if (entry.snapshot.error) publish(entry, { data: entry.snapshot.data, error: null });
  }
  await entry.pending;
}

/** After a write: keep drawing the old copies, but refetch the ones on screen now and the rest when next shown. */
export function expireAll() {
  for (const [key, entry] of entries) {
    entry.fetchedAt = 0;
    entry.pending = null;
    if (entry.listeners.size > 0 && entry.fetcher) void load(key, entry.fetcher);
  }
}

export function patch<T>(keyPrefix: string, update: (data: T) => T) {
  for (const [key, entry] of entries) {
    if (!key.startsWith(keyPrefix) || entry.snapshot.data === null) continue;
    publish(entry, { ...entry.snapshot, data: update(entry.snapshot.data as T) });
  }
}

export function useResource<T>(key: string, fetcher: () => Promise<T>): Resource<T> & { retry: () => void } {
  const subscribe = useCallback(
    (listener: () => void) => {
      const { listeners } = entryOf(key);
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    [key],
  );
  const snapshot = useSyncExternalStore(
    subscribe,
    () => entries.get(key)?.snapshot ?? EMPTY,
    () => EMPTY,
  ) as Resource<T>;
  useEffect(() => {
    void load(key, fetcher);
    // The key names everything the fetcher depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { ...snapshot, retry: () => void load(key, fetcher, 0) };
}
