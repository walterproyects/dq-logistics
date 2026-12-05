import { NextResponse } from "next/server";
import { orderFiltersSchema } from "@/modules/orders/domain/order-filters";
import { findFilterOptions } from "@/modules/orders/repositories/orders-query.repository";
import { getSession } from "@/shared/security/session";

export async function GET(request: Request) {
  if (!(await getSession())) {
    return NextResponse.json({ message: "No autorizado" }, { status: 401 });
  }

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filters = orderFiltersSchema.safeParse(params);
  if (!filters.success) {
    return NextResponse.json({ message: "Filtros inválidos" }, { status: 400 });
  }

  try {
    return NextResponse.json(await findFilterOptions(filters.data));
  } catch (error) {
    console.error(
      "Error al leer filtros:",
      (error as { cause?: { code?: string } }).cause?.code,
    );
    return NextResponse.json(
      { message: "Error interno del servidor" },
      { status: 500 },
    );
  }
}
