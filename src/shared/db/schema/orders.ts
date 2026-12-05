import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export const orders = pgTable(
  "orders",
  {
    idPaquete: bigint("id_paquete", { mode: "number" }).primaryKey(),
    codPaquete: varchar("cod_paquete", { length: 60 }),
    cliente: varchar("cliente", { length: 120 }),
    fechaFiltro: date("fecha_filtro"),
    estadoActual: varchar("estado_actual", { length: 40 }),
    diferenciaDias: smallint("diferencia_dias"),
    intentosEntrega: smallint("intentos_entrega"),
    motivoFallido1: varchar("motivo_fallido1", { length: 60 }),
    motivoFallido2: varchar("motivo_fallido2", { length: 60 }),
    departamento: varchar("departamento", { length: 40 }),
    provincia: varchar("provincia", { length: 60 }),
    distrito: varchar("distrito", { length: 60 }),
    tipoUbigeo: varchar("tipo_ubigeo", { length: 15 }),
    comprador: varchar("comprador", { length: 150 }),
    telefono: text("telefono"),
    telefonoValido: boolean("telefono_valido").notNull(),
    observaciones: text("observaciones")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    actualizadoEn: timestamp("actualizado_en", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("orders_fecha_filtro_idx").on(table.fechaFiltro),
    index("orders_observaciones_idx").using("gin", table.observaciones),
  ],
);
