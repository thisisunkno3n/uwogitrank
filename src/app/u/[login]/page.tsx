import type { Metadata } from "next";
import { ProfileScreen } from "@/ui/ProfileScreen";

interface Props {
  params: Promise<{ login: string }>;
}

/** Build each profile page once, on its first visit, then serve it from the CDN. The data loads in the browser. */
export function generateStaticParams(): { login: string }[] {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `@${(await params).login}` };
}

export default async function Page({ params }: Props) {
  const { login } = await params;
  return <ProfileScreen login={login} />;
}
