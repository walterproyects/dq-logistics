import { redirect } from "next/navigation";
import UsersPanel from "@/modules/users/components/UsersPanel";
import { getSession } from "@/shared/security/session";

export const metadata = {
  title: "Usuarios | DQ-Logistics",
};

export default async function UsersPage() {
  const session = await getSession();

  if (!session) redirect("/login");
  if (session.role !== "admin") redirect("/dashboard");

  return <UsersPanel currentUserId={Number(session.userId)} />;
}
