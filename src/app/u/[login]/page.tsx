import { ProfileScreen } from "@/ui/ProfileScreen";

export default async function Page({ params }: { params: Promise<{ login: string }> }) {
  const { login } = await params;
  return <ProfileScreen login={login} />;
}
