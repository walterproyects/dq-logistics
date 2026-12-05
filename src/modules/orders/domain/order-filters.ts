import { z } from "zod";

// Marcas que se guardan en la columna observaciones
export const OBSERVATIONS = {
  SIN_CLIENTE: "Sin cliente",
  TELEFONO_VACIO: "Teléfono vacío",
  TELEFONO_INVALIDO: "Teléfono inválido",
  SIN_UBICACION: "Sin ubicación completa",
  SIN_FECHA: "Sin fecha",
  SIN_ESTADO: "Sin estado",
  SIN_INTENTOS: "Sin intentos",
  TEXTO_RECORTADO: "Texto recortado",
} as const;

export const ANY_OBSERVATION = "ANY";
export const PAGE_SIZE = 50;

// Un filtro vacío significa "todos"
export const orderFiltersSchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .or(z.literal(""))
    .default(""),
  observation: z
    .enum([
      ANY_OBSERVATION,
      ...(Object.keys(OBSERVATIONS) as (keyof typeof OBSERVATIONS)[]),
    ])
    .or(z.literal(""))
    .default(""),
  motive: z.string().max(60).default(""),
  client: z.string().max(120).default(""),
  location: z.string().max(170).default(""), // "departamento|provincia|distrito"
  search: z.string().trim().max(60).default(""),
  page: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

export type OrderFilters = z.infer<typeof orderFiltersSchema>;

export const EMPTY_FILTERS: OrderFilters = orderFiltersSchema.parse({});

export interface OrderListItem {
  idPaquete: number;
  codPaquete: string | null;
  fechaFiltro: string | null;
  cliente: string | null;
  estadoActual: string | null;
  intentosEntrega: number | null;
  motivoFallido1: string | null;
  motivoFallido2: string | null;
  distrito: string | null;
  comprador: string | null;
  telefono: string | null;
  observaciones: string[];
}

export interface OrderPage {
  rows: OrderListItem[];
  total: number;
}

export interface FilterOption {
  value: string;
  count: number; // pedidos que traerá si se elige
}

// Cada lista se calcula con los demás filtros elegidos
export interface FilterOptions {
  months: FilterOption[];
  observations: FilterOption[];
  motives: FilterOption[];
  clients: FilterOption[];
  locations: FilterOption[];
}
