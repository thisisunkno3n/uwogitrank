import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountScreen } from "@/ui/AccountScreen";
import { Frame } from "@/ui/Frame";

export const metadata: Metadata = { title: "Edit profile" };

export default function Page() {
  return (
    <Suspense
      fallback={
        <Frame current="account">
          <div className="page-head">
            <h1>Edit profile</h1>
          </div>
        </Frame>
      }
    >
      <AccountScreen />
    </Suspense>
  );
}
