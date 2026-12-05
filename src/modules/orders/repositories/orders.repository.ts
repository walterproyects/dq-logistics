import { getTableColumns, sql } from "drizzle-orm";
import { db } from "@/shared/db/client";
import { orders } from "@/shared/db/schema";
import type { Order } from "../domain/order-row";

// Al repetirse id_paquete se actualizan todas las demás columnas con el valor nuevo
const updateOnConflict = Object.fromEntries(
  Object.entries(getTableColumns(orders))
    .filter(([key]) => key !== "idPaquete")
    .map(([key, column]) => [
      key,
      key === "actualizadoEn"
        ? sql`now()`
        : sql.raw(`excluded."${column.name}"`),
    ]),
);

/** Inserta o actualiza un bloque. No debe traer dos veces el mismo idPaquete. */
export async function upsertOrders(batch: Order[]) {
  const rows = await db
    .insert(orders)
    .values(batch)
    .onConflictDoUpdate({
      target: orders.idPaquete,
      set: updateOnConflict,
      // Una fila sin cliente no reemplaza a un pedido que sí lo tiene
      setWhere: sql`excluded.cliente is not null or ${orders.cliente} is null`,
    })
    // En PostgreSQL, xmax = 0 indica que la fila se insertó y no se actualizó
    .returning({ inserted: sql<boolean>`(xmax = 0)` });

  const inserted = rows.filter((row) => row.inserted).length;
  // Las filas que no cumplen setWhere no se devuelven
  return {
    inserted,
    updated: rows.length - inserted,
    skipped: batch.length - rows.length,
  };
}
