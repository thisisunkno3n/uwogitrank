import type { Metadata } from "next";
import { Frame } from "@/ui/Frame";
import { ScoreGuide } from "@/ui/guide";

export const metadata: Metadata = { title: "How scores work" };

export default function Page() {
  return (
    <Frame current="scores">
      <div className="guide">
        <div className="page-head">
          <h1>How scores work</h1>
          <p>Your score adds up five things. Every point comes from public GitHub work and other students.</p>
        </div>
        <ScoreGuide />
      </div>
    </Frame>
  );
}
