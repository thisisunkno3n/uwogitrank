import { revalidateTag, unstable_cache } from "next/cache";
import type { Board } from "@/server/actions";

/** On every cached public response, so one purge clears the Data Cache and the CDN together. */
export const PUBLIC_TAG = "uwogitrank-public";
const BOARD_SECONDS = 30;

export interface PublicCache {
  board(key: string[], read: () => Promise<Board>): Promise<Board>;
  /** Call after any write that changes what the board or a profile shows. */
  purge(): void;
}

export const directCache: PublicCache = {
  board: (_key, read) => read(),
  purge: () => undefined,
};

/**
 * Shared by every function instance. An in-process copy would be faster still, but a purge
 * reaches only the instance that ran it, so other instances would hide a new student.
 */
export const nextPublicCache: PublicCache = {
  board: (key, read) =>
    // A deployment can change the row shape, so it does not read the last one's entries.
    unstable_cache(read, ["board", process.env.VERCEL_DEPLOYMENT_ID ?? "local", ...key], {
      revalidate: BOARD_SECONDS,
      tags: [PUBLIC_TAG],
    })(),
  purge: () => {
    try {
      // `expire: 0` deletes. The default would serve one more stale copy, without the new student.
      revalidateTag(PUBLIC_TAG, { expire: 0 });
    } catch (error) {
      // The write already succeeded, and entries expire on their own.
      console.error("uwogitrank cache purge failed", error);
    }
  },
};
