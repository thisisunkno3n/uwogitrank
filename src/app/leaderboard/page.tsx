import type { Metadata } from "next";
import { Suspense } from "react";
import { listFaculties } from "@/domain/faculties";
import { BoardHead, BoardLoading, BoardScreen } from "@/ui/BoardScreen";
import { Frame } from "@/ui/Frame";

export const metadata: Metadata = { title: "Leaderboard" };

export default function Page() {
  return (
    <Suspense
      fallback={
        <Frame current="leaderboard">
          <BoardHead />
          <BoardLoading />
        </Frame>
      }
    >
      <BoardScreen faculties={listFaculties()} />
    </Suspense>
  );
}
