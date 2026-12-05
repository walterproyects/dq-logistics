import {
  and,
  count,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/shared/db/client";
import { orders } from "@/shared/db/schema";
import {
  CATEGORIES,
  categoryOf,
  DELIVERED_STATE,
  MIN_ORDERS_FOR_RATE,
  MOTIVE_CATEGORIES,
  TOP,
  UNCLASSIFIED,
  type DashboardData,
  type DashboardFilters,
  type Metrics,
  type Ranking,
} from "../domain/dashboard";

const countWhere = (condition: SQL) =>
  sql<number>`count(*) filter (where ${condition})`.mapWith(Number);

// Definición del diccionario: más de 1 intento, o un fallo registrado
const hasFailure = sql`(${orders.intentosEntrega} > 1 or ${orders.motivoFallido1} is not null or ${orders.motivoFallido2} is not null)`;

// "2026-03" -> desde 2026-03-01 hasta antes de 2026-04-01
function periodRange(period: string) {
  if (!period) return undefined;
  const [year, month, day] = period.split("-").map(Number);
  const start = new Date(Date.UTC(year, month ? month - 1 : 0, day || 1));
  const end = day
    ? new Date(Date.UTC(year, month - 1, day + 1))
    : month
      ? new Date(Date.UTC(year, month, 1))
      : new Date(Date.UTC(year + 1, 0, 1));
  const text = (date: Date) => date.toISOString().slice(0, 10);
  return and(
    gte(orders.fechaFiltro, text(start)),
    lt(orders.fechaFiltro, text(end)),
  );
}

function hasMotive(motives: string[]) {
  return or(
    inArray(orders.motivoFallido1, motives),
    inArray(orders.motivoFallido2, motives),
  );
}

function categoryCondition(category: string) {
  if (!category) return undefined;
  if (category !== UNCLASSIFIED) return hasMotive(MOTIVE_CATEGORIES[category]);
  const known = Object.values(MOTIVE_CATEGORIES).flat();
  return or(
    notInArray(orders.motivoFallido1, known),
    notInArray(orders.motivoFallido2, known),
  );
}

function locationCondition(location: string) {
  if (!location) return undefined;
  const [department, province, district = ""] = location.split("|");
  return and(
    eq(orders.distrito, district),
    department
      ? eq(orders.departamento, department)
      : isNull(orders.departamento),
    province ? eq(orders.provincia, province) : isNull(orders.provincia),
  );
}

// Cada gráfico aplica todos los filtros menos el suyo
function buildWhere(
  filters: DashboardFilters,
  ...ignore: (keyof DashboardFilters)[]
) {
  const f = { ...filters };
  for (const key of ignore) f[key] = "";
  return and(
    periodRange(f.period),
    f.client ? eq(orders.cliente, f.client) : undefined,
    locationCondition(f.location),
    f.motive ? hasMotive([f.motive]) : undefined,
    categoryCondition(f.category),
  );
}

const emptyMetrics = (): Metrics => ({
  total: 0,
  delivered: 0,
  failed: 0,
  observed: 0,
  retries: 0,
});

function addMetrics(target: Metrics, row: Metrics) {
  target.total += row.total;
  target.delivered += row.delivered;
  target.failed += row.failed;
  target.observed += row.observed;
  target.retries += row.retries;
}

// Un mismo motivo puede estar en la primera o la segunda columna
function countMotives(
  pairs: { first: string | null; second: string | null; total: number }[],
) {
  const totals = new Map<string, number>();
  for (const { first, second, total } of pairs) {
    for (const motive of [first, second]) {
      if (motive) totals.set(motive, (totals.get(motive) ?? 0) + total);
    }
  }
  return [...totals]
    .map(([motive, count]) => ({ motive, count }))
    .sort((a, b) => b.count - a.count);
}

const mostFailed = (a: Ranking, b: Ranking) =>
  b.failed - a.failed || a.value.localeCompare(b.value);

// Los primeros puestos, incluyendo siempre la opción elegida
function top(list: Ranking[], selected: string) {
  const first = list.slice(0, TOP);
  const chosen = list.find((row) => row.value === selected);
  return chosen && !first.includes(chosen)
    ? [...first.slice(0, TOP - 1), chosen]
    : first;
}

function previousMonth(month: string) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
}

export async function findDashboard(
  filters: DashboardFilters,
): Promise<DashboardData> {
  const failed = countWhere(hasFailure);
  const motivePairs = (where: SQL | undefined) =>
    db
      .select({
        first: orders.motivoFallido1,
        second: orders.motivoFallido2,
        total: count(),
        failed,
      })
      .from(orders)
      .where(where)
      .groupBy(orders.motivoFallido1, orders.motivoFallido2);

  const [dates, districts, motiveRows, categoryRows, clients] =
    await Promise.all([
      // Sin filtrar por periodo: sirve para el tiempo, los meses y los indicadores
      db
        .select({
          date: orders.fechaFiltro,
          total: count(),
          delivered: countWhere(
            sql`${orders.estadoActual} = ${DELIVERED_STATE}`,
          ),
          failed,
          observed: countWhere(sql`${orders.observaciones} <> '{}'`),
          retries:
            sql<number>`coalesce(sum(greatest(${orders.intentosEntrega} - 1, 0)), 0)`.mapWith(
              Number,
            ),
        })
        .from(orders)
        .where(buildWhere(filters, "period"))
        .groupBy(orders.fechaFiltro)
        .orderBy(orders.fechaFiltro),
      db
        .select({
          department: orders.departamento,
          province: orders.provincia,
          district: orders.distrito,
          total: count(),
          failed,
        })
        .from(orders)
        .where(buildWhere(filters, "location"))
        .groupBy(orders.departamento, orders.provincia, orders.distrito),
      motivePairs(buildWhere(filters, "motive")),
      motivePairs(buildWhere(filters, "motive", "category")),
      db
        .select({ client: orders.cliente, total: count(), failed })
        .from(orders)
        .where(buildWhere(filters, "client"))
        .groupBy(orders.cliente),
    ]);

  const { period } = filters;
  const years = new Set(
    dates.flatMap((row) => (row.date ? [row.date.slice(0, 4)] : [])),
  );
  // Largo del texto que agrupa las barras: año (4), mes (7) o día (10)
  const level =
    period.length >= 7 ? 10 : period.length === 4 || years.size < 2 ? 7 : 4;
  const parent = period.length === 10 ? period.slice(0, 7) : period;

  const summary = emptyMetrics();
  const months = new Map<string, Metrics>();
  const timeline = new Map<string, Metrics>();
  const group = (map: Map<string, Metrics>, key: string, row: Metrics) => {
    if (!map.has(key)) map.set(key, emptyMetrics());
    addMetrics(map.get(key)!, row);
  };

  for (const row of dates) {
    if (!period || row.date?.startsWith(period)) addMetrics(summary, row);
    if (!row.date) continue;
    group(months, row.date.slice(0, 7), row);
    if (row.date.startsWith(parent))
      group(timeline, row.date.slice(0, level), row);
  }

  const before = period.length === 7 ? previousMonth(period) : "";
  const beforeMetrics = months.get(before);

  const districtList = districts
    .flatMap((row) =>
      row.district
        ? [
            {
              value: `${row.department ?? ""}|${row.province ?? ""}|${row.district}`,
              total: row.total,
              failed: row.failed,
            },
          ]
        : [],
    )
    .filter((row) => row.failed > 0 || row.value === filters.location);

  const allMotives = countMotives(categoryRows);
  const motives = countMotives(motiveRows).filter(
    (row) => !filters.category || categoryOf(row.motive) === filters.category,
  );

  const clientList = clients.flatMap((row) =>
    row.client
      ? [{ value: row.client, total: row.total, failed: row.failed }]
      : [],
  );

  return {
    summary,
    previous:
      beforeMetrics && beforeMetrics.total >= MIN_ORDERS_FOR_RATE
        ? { month: before, ...beforeMetrics }
        : null,
    timeline: [...timeline].map(([key, m]) => ({
      period: key,
      total: m.total,
      failed: m.failed,
    })),
    months: [...months]
      .map(([month, metrics]) => ({ month, ...metrics }))
      .reverse(),
    districtsByCount: top([...districtList].sort(mostFailed), filters.location),
    districtsByRate: top(
      districtList
        .filter(
          (row) =>
            row.total >= MIN_ORDERS_FOR_RATE || row.value === filters.location,
        )
        .sort(
          (a, b) => b.failed / b.total - a.failed / a.total || mostFailed(a, b),
        ),
      filters.location,
    ),
    motives: motives.slice(0, TOP),
    categories: CATEGORIES.map((category) => ({
      category,
      count: allMotives.reduce(
        (sum, m) => sum + (categoryOf(m.motive) === category ? m.count : 0),
        0,
      ),
    })),
    failedWithoutMotive: categoryRows
      .filter((row) => !row.first && !row.second)
      .reduce((sum, row) => sum + row.failed, 0),
    clientRanking: top([...clientList].sort(mostFailed), filters.client),
    clientOptions: clientList
      .map((row) => row.value)
      .sort((a, b) => a.localeCompare(b)),
  };
}
