import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { InvalidFileError, readRows } from "@/shared/files/xlsx-reader";
import type {
  DuplicateRow,
  ImportJob,
  ImportSummary,
} from "../domain/import-job";
import {
  REQUIRED_COLUMNS,
  parseRow,
  type Order,
  type RawRow,
} from "../domain/order-row";
import {
  createBatch,
  finishBatch,
} from "../repositories/import-batches.repository";
import { upsertOrders } from "../repositories/orders.repository";

const BATCH_SIZE = 2000;
const MAX_DUPLICATES_SHOWN = 100;

// El estado vive en memoria: sirve para una sola instancia de la aplicación y se
// pierde al reiniciar. Al desplegar con un Job habrá que guardarlo fuera.
const store = globalThis as unknown as {
  importJob?: ImportJob;
  importBusy?: boolean;
};

export const getCurrentJob = (): ImportJob | null => store.importJob ?? null;

/** Reserva el único turno de carga. Devuelve false si ya hay una en curso. */
export function acquireImportSlot(): boolean {
  if (store.importBusy) return false;
  store.importBusy = true;
  return true;
}

export function releaseImportSlot() {
  store.importBusy = false;
}

/**
 * Registra la carga en el historial e inicia el procesamiento sin esperar a que
 * termine. Libera el turno al final. Si no puede registrarla, lanza el error y
 * quien llama debe limpiar el archivo y liberar el turno.
 */
export async function startImport(
  filePath: string,
  fileName: string,
  userId: number,
): Promise<ImportJob> {
  const batchId = await createBatch(fileName, userId);

  const job: ImportJob = {
    id: randomUUID(),
    batchId,
    fileName,
    status: "processing",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    error: null,
    summary: {
      read: 0,
      inserted: 0,
      updated: 0,
      rejected: 0,
      duplicated: 0,
      duplicates: [],
      invalidPhones: 0,
      rejectReasons: {},
      months: {},
    },
  };
  store.importJob = job;

  void processFile(filePath, job.summary)
    .then(() => {
      job.status = "completed";
    })
    .catch((error) => {
      // No se registra el error completo: puede incluir datos de compradores
      console.error(
        "Error en la carga:",
        error?.cause?.code ?? error?.code ?? error?.name,
      );
      job.status = "failed";
      job.error =
        error instanceof InvalidFileError
          ? error.message
          : "No se pudo completar la carga. Puedes volver a subir el archivo: no se duplicarán pedidos.";
    })
    .finally(async () => {
      // Se cierra el historial antes de marcar el fin, para que la pantalla lo
      // consulte ya actualizado
      await finishBatch(batchId, {
        status: job.status === "completed" ? "completed" : "failed",
        rowsRead: job.summary.read,
        error: job.error,
      }).catch((error) =>
        console.error("No se pudo cerrar el historial de la carga:", error?.name),
      );
      job.finishedAt = new Date().toISOString();
      await rm(filePath, { force: true }).catch(() => {});
      releaseImportSlot();
    });

  return job;
}

type Occurrence = Omit<DuplicateRow, "idPaquete" | "saved">;

// Anota la fila repetida y marca cuál de las apariciones queda guardada
function registerDuplicate(
  summary: ImportSummary,
  idPaquete: number,
  previous: Occurrence,
  current: Occurrence,
  currentWins: boolean,
) {
  summary.duplicated++;
  const listed = summary.duplicates.filter(
    (item) => item.idPaquete === idPaquete,
  );
  const toAdd: DuplicateRow[] = [];
  if (listed.length === 0) toAdd.push({ idPaquete, ...previous, saved: true });
  toAdd.push({ idPaquete, ...current, saved: false });
  if (summary.duplicates.length + toAdd.length <= MAX_DUPLICATES_SHOWN) {
    summary.duplicates.push(...toAdd);
    listed.push(...toAdd);
  }
  if (currentWins) {
    for (const item of listed) item.saved = item.row === current.row;
  }
}

async function processFile(filePath: string, summary: ImportSummary) {
  let positions: number[] | null = null;
  let rowNumber = 0;
  let rewrites = 0;
  // La fila que va ganando por cada id_paquete leído
  const seen = new Map<number, Occurrence>();
  // La clave evita repetir un id_paquete dentro del mismo bloque
  let batch = new Map<number, Order>();
  // Las filas sin cliente esperan al final: una fila completa puede venir después
  const incomplete = new Map<number, Order>();

  async function flush() {
    if (batch.size === 0) return;
    const result = await upsertOrders([...batch.values()]);
    summary.inserted += result.inserted;
    summary.updated += result.updated;
    if (result.skipped > 0) {
      const reason = "Sin cliente: el pedido ya estaba completo en la base";
      summary.rejected += result.skipped;
      summary.rejectReasons[reason] =
        (summary.rejectReasons[reason] ?? 0) + result.skipped;
    }
    batch = new Map();
  }

  for await (const cells of readRows(filePath)) {
    rowNumber++;

    if (!positions) {
      const headers = cells.map((cell) => cell?.trim().toUpperCase());
      positions = REQUIRED_COLUMNS.map((column) => headers.indexOf(column));
      const missing = REQUIRED_COLUMNS.filter((_, i) => positions![i] === -1);
      if (missing.length > 0)
        throw new InvalidFileError(`Faltan columnas: ${missing.join(", ")}`);
      continue;
    }

    if (cells.every((cell) => cell == null)) continue;
    summary.read++;

    const raw = Object.fromEntries(
      REQUIRED_COLUMNS.map((column, i) => [
        column,
        cells[positions![i]] ?? null,
      ]),
    ) as RawRow;
    const parsed = parseRow(raw);

    if (!parsed.ok) {
      summary.rejected++;
      summary.rejectReasons[parsed.reason] =
        (summary.rejectReasons[parsed.reason] ?? 0) + 1;
      continue;
    }

    const { order } = parsed;
    const id = order.idPaquete;

    const month = order.fechaFiltro?.slice(0, 7) ?? "Sin fecha";
    summary.months[month] = (summary.months[month] ?? 0) + 1;
    if (!order.telefonoValido) summary.invalidPhones++;

    const current: Occurrence = {
      row: rowNumber,
      cliente: order.cliente,
      estado: order.estadoActual,
    };
    const previous = seen.get(id);
    // Gana la última fila, salvo que venga sin cliente y la anterior lo tenga
    const wins =
      !previous || order.cliente !== null || previous.cliente === null;
    if (previous) registerDuplicate(summary, id, previous, current, wins);
    if (!wins) continue;
    seen.set(id, current);

    if (order.cliente === null) {
      incomplete.set(id, order);
      continue;
    }

    incomplete.delete(id);
    // Si la fila anterior ya se guardó en otro bloque, esta la vuelve a escribir
    if (previous && previous.cliente !== null && !batch.has(id)) rewrites++;
    batch.set(id, order);
    if (batch.size >= BATCH_SIZE) await flush();
  }

  if (!positions || summary.read === 0)
    throw new InvalidFileError("El archivo no tiene filas de datos");
  await flush();

  for (const order of incomplete.values()) {
    batch.set(order.idPaquete, order);
    if (batch.size >= BATCH_SIZE) await flush();
  }
  await flush();
  // Cada pedido se cuenta una sola vez
  summary.updated -= rewrites;
}
