import { z } from "zod";
import { orderFiltersSchema } from "@/modules/orders/domain/order-filters";

export const DELIVERED_STATE = "Despacho/Entregado";
export const CONTRACT_TARGET = 95; // % mínimo del contrato: debajo hay penalidades
export const INTERNAL_TARGET = 97; // % meta interna de Savar Express
export const RETRY_COST = { reference: 3, min: 2.5, max: 3.5 }; // USD por reintento (promedio referencial)
export const MIN_ORDERS_FOR_RATE = 100; // con menos pedidos un porcentaje engaña
export const TOP = 10;

// Clasificación del diccionario de datos; lo que no figura queda sin clasificar
export const MOTIVE_CATEGORIES: Record<string, string[]> = {
  "Calidad de datos": [
    "DIRECCION INCOMPLETA",
    "DIRECCION ERRONEA",
    "DISTRITO ERRADO",
  ],
  Cliente: [
    "AUSENTE",
    "REPROGRAMADO",
    "CLIENTE DE VIAJE",
    "RECHAZADO / ERRONEO",
  ],
  Operativo: ["CONTINGENCIA", "FUERA DE HORARIO"],
};
export const UNCLASSIFIED = "Sin clasificar";
export const CATEGORIES = [...Object.keys(MOTIVE_CATEGORIES), UNCLASSIFIED];

export const categoryOf = (motive: string) =>
  Object.keys(MOTIVE_CATEGORIES).find((key) =>
    MOTIVE_CATEGORIES[key].includes(motive),
  ) ?? UNCLASSIFIED;

// Periodo: "" (todo), "2026" (año), "2026-03" (mes) o "2026-03-15" (día)
function isPeriod(value: string) {
  if (value === "") return true;
  if (!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(value)) return false;
  const date = new Date(
    `${value}${"-01-01".slice(value.length - 4)}T00:00:00Z`,
  );
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export const dashboardFiltersSchema = orderFiltersSchema
  .pick({ client: true, location: true, motive: true })
  .extend({
    period: z.string().refine(isPeriod).default(""),
    category: z
      .string()
      .refine((value) => value === "" || CATEGORIES.includes(value))
      .default(""),
  });

export type DashboardFilters = z.infer<typeof dashboardFiltersSchema>;

export const NO_FILTERS: DashboardFilters = dashboardFiltersSchema.parse({});

export interface Metrics {
  total: number;
  delivered: number;
  failed: number; // más de 1 intento o con un motivo de fallo registrado
  observed: number; // datos incompletos o inválidos
  retries: number; // intentos adicionales al primero
}

export interface Ranking {
  value: string;
  total: number;
  failed: number;
}

export interface DashboardData {
  summary: Metrics;
  previous: (Metrics & { month: string }) | null; // mes anterior, solo al ver un mes
  // Barras de tiempo: años, meses o días según el periodo elegido
  timeline: { period: string; total: number; failed: number }[];
  months: (Metrics & { month: string })[]; // del más reciente al más antiguo
  districtsByCount: Ranking[]; // value: "departamento|provincia|distrito"
  districtsByRate: Ranking[];
  motives: { motive: string; count: number }[];
  categories: { category: string; count: number }[];
  failedWithoutMotive: number;
  clientRanking: Ranking[];
  clientOptions: string[];
}
