import { NextResponse } from "next/server";
import { dashboardFiltersSchema } from "@/modules/dashboard/domain/dashboard";
import { findDashboard } from "@/modules/dashboard/repositories/dashboard.repository";
import { getSession } from "@/shared/security/session";

export async function GET(request: Request) {
  if (!(await getSession())) {
    return NextResponse.json({ message: "No autorizado" }, { status: 401 });
  }

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filters = dashboardFiltersSchema.safeParse(params);
  if (!filters.success) {
    return NextResponse.json({ message: "Filtros inválidos" }, { status: 400 });
  }

  try {
    return NextResponse.json(await findDashboard(filters.data));
  } catch (error) {
    console.error(
      "Error en el dashboard:",
      (error as { cause?: { code?: string } }).cause?.code,
    );
    return NextResponse.json(
      { message: "Error interno del servidor" },
      { status: 500 },
    );
  }
}
