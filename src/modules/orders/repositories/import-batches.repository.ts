import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/shared/db/client";
import { importBatches, users } from "@/shared/db/schema";
import type { BatchStatus, ImportBatchItem } from "../domain/import-batch";

/** Registra el inicio de una carga y devuelve su id. */
export async function createBatch(fileName: string, userId: number): Promise<number> {
    const [row] = await db
        .insert(importBatches)
        .values({ fileName, userId })
        .returning({ id: importBatches.id });

    return row.id;
}

/** Cierra la carga. La hora de fin la pone la base de datos, igual que la de inicio. */
export async function finishBatch(
    id: number,
    result: { status: "completed" | "failed"; rowsRead: number; error: string | null },
): Promise<void> {
    await db
        .update(importBatches)
        .set({ ...result, finishedAt: sql`now()` })
        .where(eq(importBatches.id, id));
}

/** Últimas cargas, la más reciente primero. */
export async function listBatches(limit = 20): Promise<ImportBatchItem[]> {
    const rows = await db
        .select({
            id: importBatches.id,
            fileName: importBatches.fileName,
            status: importBatches.status,
            startedAt: importBatches.startedAt,
            finishedAt: importBatches.finishedAt,
            rowsRead: importBatches.rowsRead,
            userName: users.fullName,
            error: importBatches.error,
        })
        .from(importBatches)
        .innerJoin(users, eq(importBatches.userId, users.id))
        .orderBy(desc(importBatches.startedAt), desc(importBatches.id))
        .limit(limit);

    return rows.map((row) => ({
        id: row.id,
        fileName: row.fileName,
        status: row.status as BatchStatus,
        startedAt: row.startedAt.toISOString(),
        finishedAt: row.finishedAt?.toISOString() ?? null,
        durationMs: row.finishedAt ? row.finishedAt.getTime() - row.startedAt.getTime() : null,
        rowsRead: row.rowsRead,
        userName: row.userName,
        error: row.error,
    }));
}
