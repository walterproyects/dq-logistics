import { NextResponse } from "next/server";
import { userActionSchema } from "@/modules/users/domain/user";
import {
  resetUserPassword,
  setUserActive,
  unlockUser,
} from "@/modules/users/repositories/users-admin.repository";
import { userErrorResponse } from "@/modules/users/services/users-http";
import { getSession } from "@/shared/security/session";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ message: "No autorizado" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json({ message: "Acceso denegado" }, { status: 403 });
  }

  const userId = Number((await params).id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return NextResponse.json({ message: "Usuario inválido" }, { status: 400 });
  }

  try {
    const body = await request.json().catch(() => null);
    const input = userActionSchema.parse(body);

    switch (input.action) {
      case "setActive":
        await setUserActive(userId, input.isActive, Number(session.userId));
        break;
      case "resetPassword":
        await resetUserPassword(userId, input.password);
        break;
      case "unlock":
        await unlockUser(userId);
        break;
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return userErrorResponse(error, "Error al actualizar usuario:");
  }
}
