import type { Metadata } from "next";
import { Suspense } from "react";
import { JoinLoading, JoinScreen, JoinShell } from "@/ui/JoinScreen";

export const metadata: Metadata = { title: "Join" };

export default function Page() {
  return (
    <Suspense
      fallback={
        <JoinShell>
          <JoinLoading />
        </JoinShell>
      }
    >
      <JoinScreen />
    </Suspense>
  );
}
