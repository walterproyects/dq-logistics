import { db } from "./client";
import { roles, users } from "./schema";
import { hashPassword } from "../security/password";

async function main() {
  const insertedRoles = await db
    .insert(roles)
    .values([
      { code: "admin", name: "Administrador", description: "Acceso total" },
      { code: "employee", name: "Usuario", description: "Acceso básico" },
    ])
    .onConflictDoNothing()
    .returning();

  const adminRole = insertedRoles.find((r) => r.code === "admin");
  const role =
    adminRole ??
    (await db.query.roles.findFirst({
      where: (r, { eq }) => eq(r.code, "admin"),
    }));

  await db
    .insert(users)
    .values({
      fullName: "Administrador",
      email: "walter@dq.local",
      passwordHash: await hashPassword("admin2026"),
      roleId: role!.id,
    })
    .onConflictDoNothing();

  console.log("Seed completado");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
