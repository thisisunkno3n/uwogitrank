import { Suspense } from "react";
import { BoardScreen, BoardTitle } from "@/ui/BoardScreen";
import { Frame } from "@/ui/Frame";

export default function Page() {
  return (
    <Suspense
      fallback={
        <Frame current="board">
          <div className="sheet-head">
            <BoardTitle />
          </div>
          <div className="sheet-body">
            <p className="note" role="status" aria-busy="true">
              Loading the board…
            </p>
          </div>
        </Frame>
      }
    >
      <BoardScreen />
    </Suspense>
  );
}
