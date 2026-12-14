// "interrupted" no se guarda en la base: se deduce cuando una carga quedó
// como "processing" pero ya no hay ninguna en curso (por ejemplo, tras un reinicio).
export type BatchStatus = "processing" | "completed" | "failed" | "interrupted";

export interface ImportBatchItem {
    id: number;
    fileName: string;
    status: BatchStatus;
    startedAt: string;
    finishedAt: string | null;
    durationMs: number | null; // fin menos inicio; null mientras procesa
    rowsRead: number;
    userName: string;
    error: string | null;
}

/** Marca como interrumpidas las cargas que figuran "processing" sin estar en curso. */
export function markInterrupted(items: ImportBatchItem[], activeBatchId: number | null): ImportBatchItem[] {
    return items.map((item) =>
        item.status === "processing" && item.id !== activeBatchId ? { ...item, status: "interrupted" } : item,
    );
}
