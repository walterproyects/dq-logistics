// Reglas puras: convierten una fila del Excel en un pedido listo para guardar.

export const REQUIRED_COLUMNS = [
  "ID_PAQUETE",
  "COD_PAQUETE",
  "CLIENTE",
  "FECHA_FILTRO",
  "ESTADO_ACTUAL",
  "DIFERENCIA_DIAS",
  "N_INTENTOS_ENTREGA",
  "MOTIVO_FALLIDO1",
  "MOTIVO_FALLIDO2",
  "DEPARTAMENTO",
  "PROVINCIA",
  "DISTRITO",
  "TIPO_UBIGEO",
  "COMPRADOR",
  "TELEFONO_COMPRADOR",
] as const;

export type Column = (typeof REQUIRED_COLUMNS)[number];
export type RawRow = Record<Column, string | null>;
export interface Order {
  idPaquete: number;
  codPaquete: string | null;
  cliente: string | null;
  fechaFiltro: string | null;
  estadoActual: string | null;
  diferenciaDias: number | null;
  intentosEntrega: number | null;
  motivoFallido1: string | null;
  motivoFallido2: string | null;
  departamento: string | null;
  provincia: string | null;
  distrito: string | null;
  tipoUbigeo: string | null;
  comprador: string | null;
  telefono: string | null;
  telefonoValido: boolean;
  observaciones: string[];
}

export type ParsedRow =
  { ok: true; order: Order } | { ok: false; reason: string };

function clean(value: string | null): string | null {
  const text = value?.trim();
  return !text || text.toUpperCase() === "NULL" ? null : text;
}

function toInteger(value: string | null, max: number): number | null {
  if (value === null) return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= max
    ? number
    : null;
}

// Acepta el número de serie de Excel (46064) o un texto AAAA-MM-DD
export function toDate(value: string | null): string | null {
  if (value === null) return null;

  if (/^\d+(\.\d+)?$/.test(value)) {
    const serial = Math.floor(Number(value));
    // Entre 2000 y 2100. Fuera de ese rango no es una fecha válida.
    if (serial < 36526 || serial > 73415) return null;
    return new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000)
      .toISOString()
      .slice(0, 10);
  }

  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  if (!match) return null;
  const date = new Date(`${match[1]}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(match[1])
    ? match[1]
    : null;
}

// Celular de Perú: 9 dígitos que empiezan con 9. Quita separadores y el prefijo 51.
// Si no es válido, se conserva el texto original para que alguien lo revise.
export function normalizePhone(value: string | null): {
  phone: string | null;
  valid: boolean;
} {
  if (value === null) return { phone: null, valid: false };

  if (/^[\d\s()+.-]+$/.test(value)) {
    let digits = value.replace(/\.0$/, "").replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("519"))
      digits = digits.slice(2);
    if (/^9\d{8}$/.test(digits)) return { phone: digits, valid: true };
  }

  return { phone: value, valid: false };
}

// Longitudes máximas de la tabla orders
const MAX_LENGTHS = {
  codPaquete: 60,
  cliente: 120,
  estadoActual: 40,
  motivoFallido1: 60,
  motivoFallido2: 60,
  departamento: 40,
  provincia: 60,
  distrito: 60,
  tipoUbigeo: 15,
  comprador: 150,
} as const;

// Solo se rechaza una fila sin ID_PAQUETE. Lo demás se guarda y se marca.
export function parseRow(raw: RawRow): ParsedRow {
  const value = (column: Column) => clean(raw[column]);

  const idPaquete = toInteger(value("ID_PAQUETE"), Number.MAX_SAFE_INTEGER);
  if (idPaquete === null || idPaquete === 0)
    return { ok: false, reason: "ID_PAQUETE vacío o inválido" };

  const { phone, valid } = normalizePhone(value("TELEFONO_COMPRADOR"));

  const order: Order = {
    idPaquete,
    codPaquete: value("COD_PAQUETE"),
    cliente: value("CLIENTE"),
    fechaFiltro: toDate(value("FECHA_FILTRO")),
    estadoActual: value("ESTADO_ACTUAL"),
    diferenciaDias: toInteger(value("DIFERENCIA_DIAS"), 32767),
    intentosEntrega: toInteger(value("N_INTENTOS_ENTREGA"), 32767),
    motivoFallido1: value("MOTIVO_FALLIDO1")?.toUpperCase() ?? null,
    motivoFallido2: value("MOTIVO_FALLIDO2")?.toUpperCase() ?? null,
    departamento: value("DEPARTAMENTO"),
    provincia: value("PROVINCIA"),
    distrito: value("DISTRITO"),
    tipoUbigeo: value("TIPO_UBIGEO"),
    comprador: value("COMPRADOR"),
    telefono: phone,
    telefonoValido: valid,
    observaciones: [],
  };

  const marks = order.observaciones;
  if (order.cliente === null) marks.push("SIN_CLIENTE");
  if (phone === null) marks.push("TELEFONO_VACIO");
  else if (!valid) marks.push("TELEFONO_INVALIDO");
  if (!order.departamento || !order.provincia || !order.distrito)
    marks.push("SIN_UBICACION");
  if (order.fechaFiltro === null) marks.push("SIN_FECHA");
  if (order.estadoActual === null) marks.push("SIN_ESTADO");
  if (order.intentosEntrega === null) marks.push("SIN_INTENTOS");

  // Un texto que no cabe en su columna se recorta y se marca
  for (const field of Object.keys(
    MAX_LENGTHS,
  ) as (keyof typeof MAX_LENGTHS)[]) {
    const text = order[field];
    if (text && text.length > MAX_LENGTHS[field]) {
      order[field] = text.slice(0, MAX_LENGTHS[field]);
      if (!marks.includes("TEXTO_RECORTADO")) marks.push("TEXTO_RECORTADO");
    }
  }

  return { ok: true, order };
}
