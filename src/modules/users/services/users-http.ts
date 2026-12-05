import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { UserError } from "../domain/user";

/** Convierte cualquier error de los endpoints de usuarios en una respuesta JSON. */
export function userErrorResponse(error: unknown, context: string) {
  if (error instanceof UserError) {
    return NextResponse.json(
      { message: error.message },
      { status: error.status },
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { message: error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  }
  console.error(
    context,
    (error as { cause?: { code?: string } }).cause?.code ??
      (error as Error).name,
  );
  return NextResponse.json(
    { message: "Error interno del servidor" },
    { status: 500 },
  );
}
