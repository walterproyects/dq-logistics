"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  LinearProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import type { DuplicateRow, ImportJob } from "../domain/import-job";
import UploadHistory from "./UploadHistory";

const ENDPOINT = "/api/orders/import";
const format = (value: number) => value.toLocaleString("es-PE");

const duration = (ms: number) => {
  const seconds = Math.round(ms / 1000);
  return seconds < 60
    ? `${seconds} s`
    : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
};

export default function UploadPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null); // null = no se está subiendo
  const [job, setJob] = useState<ImportJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadMs, setUploadMs] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch(ENDPOINT, { cache: "no-store" }).catch(
      () => null,
    );
    if (response?.status === 401)
      return setError("Tu sesión venció. Vuelve a iniciar sesión.");
    if (response?.ok) setJob((await response.json()).job);
  }, []);

  // Al entrar, muestra la última carga si existe
  useEffect(() => {
    const timer = setTimeout(refresh, 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  // Mientras se procesa, consulta el avance cada 2 segundos
  const processing = job?.status === "processing";
  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [processing, refresh]);

  // XMLHttpRequest permite mostrar el porcentaje de subida
  function upload() {
    if (!file) return;
    setError(null);
    setJob(null);
    setProgress(0);
    setUploadMs(null);
    const start = performance.now();

    const request = new XMLHttpRequest();
    request.open("POST", `${ENDPOINT}?name=${encodeURIComponent(file.name)}`);
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable)
        setProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => {
      setUploadMs(performance.now() - start);
      setProgress(null);
      let data: { job?: ImportJob; message?: string } = {};
      try {
        data = JSON.parse(request.responseText);
      } catch {}
      if (request.status === 202 && data.job) setJob(data.job);
      else setError(data.message ?? "No se pudo subir el archivo");
    };
    request.onerror = () => {
      setProgress(null);
      setError("Error de conexión. Intenta nuevamente.");
    };
    request.send(file);
  }

  const busy = progress !== null || processing;
  const summary = job?.summary;

  return (
    <>
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>
        Cargar archivo
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Sube el Excel de pedidos. Si un pedido ya existe, se actualiza.
      </Typography>

      <Paper elevation={2} sx={{ p: 3, borderRadius: 3, mb: 2 }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          sx={{ alignItems: { sm: "center" } }}
        >
          <Button
            component="label"
            variant="outlined"
            startIcon={<UploadFileIcon />}
            disabled={busy}
          >
            Elegir archivo
            <input
              hidden
              type="file"
              accept=".xlsx"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </Button>
          <Typography sx={{ flexGrow: 1 }} noWrap>
            {file ? file.name : "Ningún archivo seleccionado"}
          </Typography>
          <Button variant="contained" onClick={upload} disabled={!file || busy}>
            Procesar
          </Button>
        </Stack>

        {progress !== null && (
          <Box sx={{ mt: 2 }}>
            <Typography variant="body2" sx={{ mb: 1 }}>
              Subiendo: {progress}%
            </Typography>
            <LinearProgress variant="determinate" value={progress} />
          </Box>
        )}
        {processing && summary && (
          <Box sx={{ mt: 2 }}>
            <Typography variant="body2" sx={{ mb: 1 }}>
              Procesando {job.fileName}: {format(summary.read)} filas leídas
            </Typography>
            <LinearProgress />
          </Box>
        )}
      </Paper>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {job?.status === "failed" && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {job.error}
        </Alert>
      )}

      {job?.status === "completed" && summary && (
        <>
          <Alert severity="success" sx={{ mb: 2 }}>
            Carga terminada: {job.fileName}
            {uploadMs !== null && ` · Subida: ${duration(uploadMs)}`}
            {job.finishedAt &&
              ` · Procesamiento: ${duration(Date.parse(job.finishedAt) - Date.parse(job.startedAt))}`}
          </Alert>
          <Stack
            direction="row"
            useFlexGap
            spacing={2}
            sx={{ flexWrap: "wrap", mb: 2 }}
          >
            {[
              ["Filas leídas", summary.read],
              ["Pedidos nuevos", summary.inserted],
              ["Actualizados", summary.updated],
              ["Repetidos en el archivo", summary.duplicated],
              ["Filas rechazadas", summary.rejected],
              ["Teléfonos observados", summary.invalidPhones],
            ].map(([label, value]) => (
              <Paper
                key={label}
                elevation={1}
                sx={{ p: 2, flex: "1 1 180px", borderRadius: 3 }}
              >
                <Typography variant="body2" color="text.secondary">
                  {label}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                  {format(value as number)}
                </Typography>
              </Paper>
            ))}
          </Stack>

          {summary.duplicates?.length > 0 && (
            <DuplicatesTable rows={summary.duplicates} />
          )}

          <Stack
            direction={{ xs: "column", md: "row" }}
            spacing={2}
            sx={{ alignItems: "flex-start" }}
          >
            <CountTable
              title="Mes"
              rows={Object.entries(summary.months).sort()}
            />
            {summary.rejected > 0 && (
              <CountTable
                title="Motivo de rechazo"
                rows={Object.entries(summary.rejectReasons)}
              />
            )}
          </Stack>
        </>
      )}

      <UploadHistory reloadKey={`${job?.id ?? ""}:${job?.finishedAt ?? ""}`} />
    </>
  );
}

function CountTable({
  title,
  rows,
}: {
  title: string;
  rows: [string, number][];
}) {
  return (
    <Paper elevation={1} sx={{ flex: 1, width: "100%", borderRadius: 3 }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>{title}</TableCell>
            <TableCell align="right">Filas</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(([label, value]) => (
            <TableRow key={label}>
              <TableCell>{label}</TableCell>
              <TableCell align="right">{format(value)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Paper>
  );
}

function DuplicatesTable({ rows }: { rows: DuplicateRow[] }) {
  return (
    <Paper elevation={1} sx={{ borderRadius: 3, mb: 2, overflowX: "auto" }}>
      <Typography sx={{ fontWeight: 700, p: 2 }}>
        Detalle de repetidos (hasta 100 filas)
      </Typography>
      <Table size="small">
        <TableHead>
          <TableRow>
            {["ID_PAQUETE", "Fila", "Cliente", "Estado", "Resultado"].map(
              (title) => (
                <TableCell key={title}>{title}</TableCell>
              ),
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((item) => (
            <TableRow key={item.row}>
              <TableCell>{item.idPaquete}</TableCell>
              <TableCell>{item.row}</TableCell>
              <TableCell>{item.cliente ?? "Sin cliente"}</TableCell>
              <TableCell>{item.estado ?? "Sin estado"}</TableCell>
              <TableCell>{item.saved ? "Guardada" : "Descartada"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Paper>
  );
}
