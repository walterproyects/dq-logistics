import { createReadStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { orderFiltersSchema } from "@/modules/orders/domain/order-filters";
import { writeOrdersExcel } from "@/modules/orders/services/export.service";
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

  // El Excel se arma en un archivo temporal que se borra al terminar la descarga
  const folder = await mkdtemp(join(tmpdir(), "dq-export-"));
  const cleanUp = () => rm(folder, { recursive: true, force: true });

  try {
    const path = join(folder, "pedidos.xlsx");
    await writeOrdersExcel(filters.data, path);
    const { size } = await stat(path);
    const file = createReadStream(path).on("close", cleanUp);
    const name = `pedidos_${filters.data.month || "todos"}.xlsx`;

    return new Response(Readable.toWeb(file) as ReadableStream, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Content-Length": String(size),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    await cleanUp();
    console.error(
      "Error al exportar pedidos:",
      (error as { cause?: { code?: string } }).cause?.code,
    );
    return NextResponse.json(
      { message: "Error interno del servidor" },
      { status: 500 },
    );
  }
}
