import { and, asc, count, eq, ne } from "drizzle-orm";
import { db } from "@/shared/db/client";
import { roles, users } from "@/shared/db/schema";
import { hashPassword } from "@/shared/security/password";
import {
  UserError,
  type CreateUserInput,
  type UserListItem,
} from "../domain/user";

function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } };
  return e.code === "23505" || e.cause?.code === "23505";
}

export async function listUsers(): Promise<UserListItem[]> {
  const now = Date.now();

  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      role: roles.code,
      isActive: users.isActive,
      lockedUntil: users.lockedUntil,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .orderBy(asc(users.fullName));

  return rows.map((row) => ({
    id: row.id,
    fullName: row.fullName,
    email: row.email,
    role: row.role,
    isActive: row.isActive,
    isLocked: row.lockedUntil !== null && row.lockedUntil.getTime() > now,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function createUser(input: CreateUserInput): Promise<number> {
  const [role] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.code, input.role))
    .limit(1);
  if (!role) {
    throw new UserError("El rol seleccionado no existe", 400);
  }

  const passwordHash = await hashPassword(input.password);

  try {
    const [created] = await db
      .insert(users)
      .values({
        fullName: input.fullName,
        email: input.email,
        passwordHash,
        roleId: role.id,
      })
      .returning({ id: users.id });

    return created.id;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new UserError("Ya existe un usuario con ese correo", 409);
    }
    throw error;
  }
}

async function findTarget(userId: number) {
  const [row] = await db
    .select({ id: users.id, roleCode: roles.code, isActive: users.isActive })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, userId))
    .limit(1);

  if (!row) {
    throw new UserError("Usuario no encontrado", 404);
  }
  return row;
}

export async function setUserActive(
  userId: number,
  isActive: boolean,
  actorId: number,
): Promise<void> {
  if (!isActive && userId === actorId) {
    throw new UserError("No puedes desactivar tu propia cuenta", 400);
  }

  const target = await findTarget(userId);

  // Siempre debe quedar al menos un administrador activo
  if (!isActive && target.roleCode === "admin" && target.isActive) {
    const [{ total }] = await db
      .select({ total: count() })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(
        and(
          eq(roles.code, "admin"),
          eq(users.isActive, true),
          ne(users.id, userId),
        ),
      );

    if (total === 0) {
      throw new UserError("Debe quedar al menos un administrador activo", 400);
    }
  }

  await db
    .update(users)
    .set({ isActive, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

export async function resetUserPassword(
  userId: number,
  password: string,
): Promise<void> {
  await findTarget(userId);
  const passwordHash = await hashPassword(password);

  // También limpia el bloqueo, para que pueda entrar con la clave nueva
  await db
    .update(users)
    .set({
      passwordHash,
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}

export async function unlockUser(userId: number): Promise<void> {
  await findTarget(userId);

  await db
    .update(users)
    .set({ failedAttempts: 0, lockedUntil: null, updatedAt: new Date() })
    .where(eq(users.id, userId));
}
