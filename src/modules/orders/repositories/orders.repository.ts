import { getTableColumns, getTableName, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "@/shared/db/client";
import { orders } from "@/shared/db/schema";
import type { Order } from "../domain/order-row";

// El bloque viaja como UN solo JSON y PostgreSQL lo convierte en filas con
// jsonb_to_recordset. Armar un INSERT con Drizzle para 2000 filas son 34.000
// parámetros y consume mucha CPU en Node, que es también quien lee el Excel.
// Las columnas se sacan del esquema para que este código no se desincronice.
const table = getTableName(orders);
const quote = (name: string) => `"${name}"`;

// Todas menos actualizadoEn: esa la pone la base (valor por defecto / now())
const insertColumns = Object.entries(getTableColumns(orders)).filter(
  ([key]) => key !== "actualizadoEn",
) as [keyof Order, PgColumn][];

const columnList = sql.raw(
  insertColumns.map(([, column]) => quote(column.name)).join(", "),
);
const recordDefinition = sql.raw(
  insertColumns
    .map(([, column]) => `${quote(column.name)} ${column.getSQLType()}`)
    .join(", "),
);

// Al repetirse id_paquete se actualizan todas las demás columnas con el valor nuevo
const updateAssignments = sql.raw(
  [
    ...insertColumns
      .filter(([key]) => key !== "idPaquete")
      .map(([, column]) => `${quote(column.name)} = excluded.${quote(column.name)}`),
    `${quote(orders.actualizadoEn.name)} = now()`,
  ].join(", "),
);

const clienteColumn = quote(orders.cliente.name);
const idColumn = quote(orders.idPaquete.name);

function toRecord(order: Order) {
  const record: Record<string, unknown> = {};
  for (const [key, column] of insertColumns) record[column.name] = order[key];
  return record;
}

/** Inserta o actualiza un bloque. No debe traer dos veces el mismo idPaquete. */
export async function upsertOrders(batch: Order[]) {
  const payload = JSON.stringify(batch.map(toRecord));

  const result = await db.execute<{ inserted: boolean }>(sql`
    INSERT INTO ${sql.raw(quote(table))} (${columnList})
    SELECT ${columnList}
    FROM jsonb_to_recordset(${payload}::jsonb) AS t(${recordDefinition})
    ON CONFLICT (${sql.raw(idColumn)}) DO UPDATE SET ${updateAssignments}
    -- Una fila sin cliente no reemplaza a un pedido que sí lo tiene
    WHERE excluded.${sql.raw(clienteColumn)} IS NOT NULL
       OR ${sql.raw(quote(table))}.${sql.raw(clienteColumn)} IS NULL
    -- En PostgreSQL, xmax = 0 indica que la fila se insertó y no se actualizó
    RETURNING (xmax = 0) AS inserted
  `);

  const rows = result.rows;
  const inserted = rows.filter((row) => row.inserted).length;
  // Las filas que no cumplen el WHERE no se devuelven
  return {
    inserted,
    updated: rows.length - inserted,
    skipped: batch.length - rows.length,
  };
}
