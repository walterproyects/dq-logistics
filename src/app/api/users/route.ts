import { NextResponse } from "next/server";
import { createUserSchema } from "@/modules/users/domain/user";
import {
  createUser,
  listUsers,
} from "@/modules/users/repositories/users-admin.repository";
import { userErrorResponse } from "@/modules/users/services/users-http";
import { getSession } from "@/shared/security/session";

// Solo el administrador gestiona usuarios
async function requireAdmin() {
  const session = await getSession();
  if (!session) {
    return {
      error: NextResponse.json({ message: "No autorizado" }, { status: 401 }),
    };
  }
  if (session.role !== "admin") {
    return {
      error: NextResponse.json({ message: "Acceso denegado" }, { status: 403 }),
    };
  }
  return { session };
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    return NextResponse.json(await listUsers());
  } catch (error) {
    return userErrorResponse(error, "Error al listar usuarios:");
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await request.json().catch(() => null);
    const input = createUserSchema.parse(body);
    const id = await createUser(input);
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    return userErrorResponse(error, "Error al crear usuario:");
  }
}
