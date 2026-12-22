import { Suspense } from "react";
import { AccountScreen } from "@/ui/AccountScreen";
import { Frame } from "@/ui/Frame";

export default function Page() {
  return (
    <Suspense
      fallback={
        <Frame current="me">
          <h1 className="sheet-title">me</h1>
          <p className="note">loading</p>
        </Frame>
      }
    >
      <AccountScreen />
    </Suspense>
  );
}
