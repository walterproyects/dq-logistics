import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { NextResponse } from "next/server";
import {
  acquireImportSlot,
  getCurrentJob,
  releaseImportSlot,
  startImport,
} from "@/modules/orders/services/import.service";
import { getSession } from "@/shared/security/session";

const MAX_BYTES = 500 * 1024 * 1024;

class TooLargeError extends Error {}

const reply = (message: string, status: number) =>
  NextResponse.json({ message }, { status });

export async function GET() {
  if (!(await getSession())) return reply("No autorizado", 401);
  return NextResponse.json({ job: getCurrentJob() });
}

// El archivo llega como cuerpo binario para escribirlo en disco sin tenerlo en memoria
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return reply("No autorizado", 401);

  const fileName = new URL(request.url).searchParams.get("name") ?? "";
  if (!fileName.toLowerCase().endsWith(".xlsx"))
    return reply("Sube un archivo .xlsx", 400);
  if (request.headers.get("content-type") !== "application/octet-stream")
    return reply("Formato no admitido", 415);
  if (!request.body) return reply("El archivo está vacío", 400);
  if (!acquireImportSlot())
    return reply("Ya hay una carga en proceso. Espera a que termine.", 409);

  const filePath = join(tmpdir(), `dq-import-${randomUUID()}.xlsx`);

  try {
    let received = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        received += chunk.length;
        done(received > MAX_BYTES ? new TooLargeError() : null, chunk);
      },
    });
    await pipeline(
      Readable.fromWeb(request.body as ReadableStream),
      limit,
      createWriteStream(filePath),
    );
  } catch (error) {
    await rm(filePath, { force: true });
    releaseImportSlot();
    if (error instanceof TooLargeError)
      return reply("El archivo supera los 500 MB", 413);
    return reply("No se pudo recibir el archivo", 500);
  }

  try {
    const job = await startImport(filePath, fileName, Number(session.userId));
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) {
    // No se pudo registrar la carga: se descarta el archivo y se libera el turno
    await rm(filePath, { force: true });
    releaseImportSlot();
    console.error("No se pudo iniciar la carga:", (error as Error)?.name);
    return reply("No se pudo iniciar la carga", 500);
  }
}
