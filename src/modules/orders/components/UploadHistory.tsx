"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  Chip,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import type { BatchStatus, ImportBatchItem } from "../domain/import-batch";

const ENDPOINT = "/api/orders/import/history";

const STATUS: Record<
  BatchStatus,
  { label: string; color: "info" | "success" | "error" | "warning" }
> = {
  processing: { label: "Procesando", color: "info" },
  completed: { label: "Completada", color: "success" },
  failed: { label: "Fallida", color: "error" },
  interrupted: { label: "Interrumpida", color: "warning" },
};

const dateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("es-PE", {
        timeZone: "America/Lima",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      })
    : "—";

function duration(ms: number) {
  const total = Math.round(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours} h ${minutes} min ${seconds} s`;
  if (minutes > 0) return `${minutes} min ${seconds} s`;
  return `${seconds} s`;
}

// reloadKey cambia al iniciar o terminar una carga, y eso vuelve a consultar el historial
export default function UploadHistory({ reloadKey }: { reloadKey: string }) {
  const [batches, setBatches] = useState<ImportBatchItem[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    fetch(ENDPOINT, { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401)
          throw new Error("Tu sesión venció. Vuelve a iniciar sesión.");
        if (!response.ok) throw new Error("No se pudo cargar el historial.");
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setBatches(data.batches);
        setError("");
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  return (
    <Paper elevation={1} sx={{ borderRadius: 3, mt: 3, overflowX: "auto" }}>
      <Typography sx={{ fontWeight: 700, p: 2 }}>
        Historial de cargas (últimas 20)
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mx: 2, mb: 2 }}>
          {error}
        </Alert>
      )}
      {!error && batches === null && (
        <Typography color="text.secondary" sx={{ px: 2, pb: 2 }}>
          Cargando…
        </Typography>
      )}
      {batches?.length === 0 && (
        <Typography color="text.secondary" sx={{ px: 2, pb: 2 }}>
          Aún no hay cargas registradas.
        </Typography>
      )}

      {batches && batches.length > 0 && (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Archivo</TableCell>
                <TableCell>Hora de inicio</TableCell>
                <TableCell>Hora de fin</TableCell>
                <TableCell>Tiempo realizado</TableCell>
                <TableCell>Estado</TableCell>
                <TableCell align="right">Filas leídas</TableCell>
                <TableCell>Usuario</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {batches.map((batch) => {
                const status = STATUS[batch.status];
                const chip = (
                  <Chip size="small" label={status.label} color={status.color} />
                );

                return (
                  <TableRow key={batch.id} hover>
                    <TableCell>{batch.fileName}</TableCell>
                    <TableCell>{dateTime(batch.startedAt)}</TableCell>
                    <TableCell>{dateTime(batch.finishedAt)}</TableCell>
                    <TableCell>
                      {batch.durationMs === null
                        ? "—"
                        : duration(batch.durationMs)}
                    </TableCell>
                    <TableCell>
                      {batch.error ? (
                        <Tooltip title={batch.error}>{chip}</Tooltip>
                      ) : (
                        chip
                      )}
                    </TableCell>
                    <TableCell align="right">
                      {batch.rowsRead.toLocaleString("es-PE")}
                    </TableCell>
                    <TableCell>{batch.userName}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Paper>
  );
}
