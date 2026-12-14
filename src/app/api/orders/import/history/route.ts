import { NextResponse } from "next/server";
import { markInterrupted } from "@/modules/orders/domain/import-batch";
import { listBatches } from "@/modules/orders/repositories/import-batches.repository";
import { getCurrentJob } from "@/modules/orders/services/import.service";
import { getSession } from "@/shared/security/session";

export async function GET() {
    if (!(await getSession())) {
        return NextResponse.json({ message: "No autorizado" }, { status: 401 });
    }

    try {
        // Una carga está en curso mientras su fin no se haya marcado
        const job = getCurrentJob();
        const activeBatchId = job && !job.finishedAt ? job.batchId : null;

        return NextResponse.json({ batches: markInterrupted(await listBatches(20), activeBatchId) });
    } catch (error) {
        console.error("Error al listar el historial de cargas:", (error as { cause?: { code?: string } }).cause?.code);
        return NextResponse.json({ message: "Error interno del servidor" }, { status: 500 });
    }
}
