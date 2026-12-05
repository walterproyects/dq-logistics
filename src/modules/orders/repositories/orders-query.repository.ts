import {
  and,
  arrayContains,
  count,
  desc,
  eq,
  gte,
  isNull,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/shared/db/client";
import { orders } from "@/shared/db/schema";
import {
  ANY_OBSERVATION,
  PAGE_SIZE,
  type FilterOption,
  type FilterOptions,
  type OrderFilters,
  type OrderPage,
} from "../domain/order-filters";

// "2026-12" -> "2027-01-01"
function nextMonthStart(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10);
}

function buildWhere(filters: OrderFilters): SQL | undefined {
  const conditions: (SQL | undefined)[] = [];
  const { month, observation, motive, client, location, search } = filters;

  // Comparar por rango permite usar el índice de fecha_filtro
  if (month) {
    conditions.push(
      gte(orders.fechaFiltro, `${month}-01`),
      lt(orders.fechaFiltro, nextMonthStart(month)),
    );
  }
  if (observation === ANY_OBSERVATION)
    conditions.push(sql`${orders.observaciones} <> '{}'`);
  else if (observation)
    conditions.push(arrayContains(orders.observaciones, [observation]));
  if (motive)
    conditions.push(
      or(eq(orders.motivoFallido1, motive), eq(orders.motivoFallido2, motive)),
    );
  if (client) conditions.push(eq(orders.cliente, client));
  if (location) {
    // Hay distritos con el mismo nombre, por eso se compara la ubicación completa
    const [department, province, district = ""] = location.split("|");
    conditions.push(
      eq(orders.distrito, district),
      department
        ? eq(orders.departamento, department)
        : isNull(orders.departamento),
      province ? eq(orders.provincia, province) : isNull(orders.provincia),
    );
  }
  if (search) {
    // Un número puede ser el ID o el código del paquete
    const byId = /^\d{1,15}$/.test(search)
      ? eq(orders.idPaquete, Number(search))
      : undefined;
    conditions.push(or(byId, eq(orders.codPaquete, search)));
  }

  return and(...conditions);
}

export async function findOrders(filters: OrderFilters): Promise<OrderPage> {
  const where = buildWhere(filters);

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        idPaquete: orders.idPaquete,
        codPaquete: orders.codPaquete,
        fechaFiltro: orders.fechaFiltro,
        cliente: orders.cliente,
        estadoActual: orders.estadoActual,
        intentosEntrega: orders.intentosEntrega,
        motivoFallido1: orders.motivoFallido1,
        motivoFallido2: orders.motivoFallido2,
        distrito: orders.distrito,
        comprador: orders.comprador,
        telefono: orders.telefono,
        observaciones: orders.observaciones,
      })
      .from(orders)
      .where(where)
      .orderBy(desc(orders.fechaFiltro), desc(orders.idPaquete))
      .limit(PAGE_SIZE)
      .offset(filters.page * PAGE_SIZE),
    db.select({ total: count() }).from(orders).where(where),
  ]);

  return { rows, total };
}

// Nombres de columna tal como los devuelve PostgreSQL
export type OrderExportRow = {
  id_paquete: string; // bigint llega como texto
  cod_paquete: string | null;
  fecha_filtro: string | null;
  cliente: string | null;
  estado_actual: string | null;
  diferencia_dias: number | null;
  intentos_entrega: number | null;
  motivo_fallido1: string | null;
  motivo_fallido2: string | null;
  departamento: string | null;
  provincia: string | null;
  distrito: string | null;
  tipo_ubigeo: string | null;
  comprador: string | null;
  telefono: string | null;
  telefono_valido: boolean;
  observaciones: string[];
};

const EXPORT_BLOCK = 5000;

// Recorre todos los pedidos filtrados por bloques, usando un cursor de PostgreSQL
export async function readOrdersInBlocks(
  filters: OrderFilters,
  onBlock: (rows: OrderExportRow[]) => void,
) {
  const query = db
    .select()
    .from(orders)
    .where(buildWhere(filters))
    .orderBy(desc(orders.fechaFiltro), desc(orders.idPaquete));

  await db.transaction(async (tx) => {
    await tx.execute(
      sql`declare orders_export no scroll cursor for ${query.getSQL()}`,
    );

    for (;;) {
      const { rows } = await tx.execute<OrderExportRow>(
        sql.raw(`fetch ${EXPORT_BLOCK} from orders_export`),
      );
      if (rows.length === 0) break;
      onBlock(rows);
    }
  });
}

// Suma los totales por valor; un pedido cuenta una sola vez por cada valor
function tally(
  groups: { values: (string | null)[]; total: number }[],
): FilterOption[] {
  const totals = new Map<string, number>();
  for (const { values, total } of groups) {
    for (const value of new Set(values)) {
      if (value) totals.set(value, (totals.get(value) ?? 0) + total);
    }
  }
  // Primero los que tienen más pedidos
  return [...totals]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export async function findFilterOptions(
  filters: OrderFilters,
): Promise<FilterOptions> {
  // Cada lista ignora su propio filtro, para poder cambiar de opción
  const without = (key: keyof OrderFilters) =>
    buildWhere({ ...filters, [key]: "" });
  const total = count();

  const [dates, marks, motives, clients, locations] = await Promise.all([
    db
      .select({ date: orders.fechaFiltro, total })
      .from(orders)
      .where(without("month"))
      .groupBy(orders.fechaFiltro),
    db
      .select({ marks: orders.observaciones, total })
      .from(orders)
      .where(without("observation"))
      .groupBy(orders.observaciones),
    db
      .select({
        first: orders.motivoFallido1,
        second: orders.motivoFallido2,
        total,
      })
      .from(orders)
      .where(without("motive"))
      .groupBy(orders.motivoFallido1, orders.motivoFallido2),
    db
      .select({ client: orders.cliente, total })
      .from(orders)
      .where(without("client"))
      .groupBy(orders.cliente),
    db
      .select({
        department: orders.departamento,
        province: orders.provincia,
        district: orders.distrito,
        total,
      })
      .from(orders)
      .where(without("location"))
      .groupBy(orders.departamento, orders.provincia, orders.distrito),
  ]);

  return {
    months: tally(
      dates.map((row) => ({
        values: [row.date?.slice(0, 7) ?? null],
        total: row.total,
      })),
    ).sort((a, b) => b.value.localeCompare(a.value)),
    observations: tally(
      marks.map((row) => ({
        values: row.marks.length ? [ANY_OBSERVATION, ...row.marks] : [],
        total: row.total,
      })),
    ),
    motives: tally(
      motives.map((row) => ({
        values: [row.first, row.second],
        total: row.total,
      })),
    ),
    clients: tally(
      clients.map((row) => ({ values: [row.client], total: row.total })),
    ),
    locations: tally(
      locations.map((row) => ({
        values: [
          row.district &&
            `${row.department ?? ""}|${row.province ?? ""}|${row.district}`,
        ],
        total: row.total,
      })),
    ),
  };
}
