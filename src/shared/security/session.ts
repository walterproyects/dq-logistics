import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySession } from "./jwt";
import { isRole, type Role } from "./roles";

/** Sesión válida con un rol reconocido, o null. Usar en cada API protegida. */
export async function getSession(): Promise<{
  userId: string;
  role: Role;
} | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token) : null;
  return session && isRole(session.role)
    ? { userId: session.sub, role: session.role }
    : null;
}
