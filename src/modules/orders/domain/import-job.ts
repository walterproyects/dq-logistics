// Estado de una carga. Lo usan el servidor y la pantalla.
export interface DuplicateRow {
  idPaquete: number;
  row: number; // número de fila en el Excel
  cliente: string | null;
  estado: string | null;
  saved: boolean; // true en la fila que queda guardada
}

export interface ImportSummary {
  read: number;
  inserted: number;
  updated: number;
  rejected: number;
  duplicated: number;
  duplicates: DuplicateRow[]; // solo las primeras, para mostrarlas
  invalidPhones: number;
  rejectReasons: Record<string, number>;
  months: Record<string, number>; // "2026-10" -> filas aceptadas
}

export interface ImportJob {
  id: string;
  batchId: number; // registro de esta carga en import_batches
  fileName: string;
  status: "processing" | "completed" | "failed";
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
  summary: ImportSummary;
}
