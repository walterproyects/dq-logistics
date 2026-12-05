"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  Autocomplete,
  Button,
  Chip,
  createFilterOptions,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { DataGrid, type GridColDef } from "@mui/x-data-grid";
import { esES } from "@mui/x-data-grid/locales";
import {
  ANY_OBSERVATION,
  EMPTY_FILTERS,
  OBSERVATIONS,
  orderFiltersSchema,
  PAGE_SIZE,
  type FilterOption,
  type FilterOptions,
  type OrderFilters,
  type OrderListItem,
  type OrderPage,
} from "../domain/order-filters";

const label = (mark: string) =>
  OBSERVATIONS[mark as keyof typeof OBSERVATIONS] ?? mark;

const columns: GridColDef<OrderListItem>[] = [
  { field: "idPaquete", headerName: "ID", width: 110 },
  { field: "codPaquete", headerName: "Código", width: 180 },
  { field: "fechaFiltro", headerName: "Fecha", width: 110 },
  { field: "cliente", headerName: "Cliente", width: 220 },
  { field: "estadoActual", headerName: "Estado", width: 170 },
  { field: "intentosEntrega", headerName: "Intentos", width: 90 },
  { field: "motivoFallido1", headerName: "Motivo 1", width: 190 },
  { field: "motivoFallido2", headerName: "Motivo 2", width: 190 },
  { field: "distrito", headerName: "Distrito", width: 170 },
  { field: "comprador", headerName: "Comprador", width: 220 },
  { field: "telefono", headerName: "Teléfono", width: 130 },
  {
    field: "observaciones",
    headerName: "Observaciones",
    width: 280,
    renderCell: ({ row }) => (
      <Stack
        direction="row"
        spacing={0.5}
        sx={{ alignItems: "center", height: "100%" }}
      >
        {row.observaciones.map((mark) => (
          <Chip
            key={mark}
            label={label(mark)}
            size="small"
            color="warning"
            variant="outlined"
          />
        ))}
      </Stack>
    ),
  },
];

const withCount = (text: string, count: number) =>
  `${text} (${count.toLocaleString("es-PE")})`;

const observationLabel = (value: string) =>
  value === ANY_OBSERVATION ? "Con cualquier observación" : label(value);

// "LIMA|LIMA|MIRAFLORES" -> "MIRAFLORES (LIMA, LIMA)"
function locationLabel(location: string) {
  const [department, province, district] = location.split("|");
  return `${district} (${province || "?"}, ${department || "?"})`;
}

// La opción elegida debe seguir en la lista aunque ya no tenga resultados
function keepSelected(options: FilterOption[], value: string): FilterOption[] {
  if (!value || options.some((option) => option.value === value))
    return options;
  return [{ value, count: 0 }, ...options];
}

// Hay más de mil distritos: se muestran los primeros 100 que coinciden
const limitOptions = createFilterOptions<FilterOption>({ limit: 100 });

interface FilterProps {
  label: string;
  width: number;
  value: string;
  options: FilterOption[];
  disabled: boolean;
  onChange: (value: string) => void;
  text?: (value: string) => string;
}

function SelectFilter({
  label,
  width,
  value,
  options,
  disabled,
  onChange,
  text = (v) => v,
}: FilterProps) {
  return (
    <TextField
      select
      size="small"
      label={label}
      sx={{ minWidth: width }}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      slotProps={{
        select: { displayEmpty: true },
        inputLabel: { shrink: true },
      }}
    >
      <MenuItem value="">Todos</MenuItem>
      {keepSelected(options, value).map((option) => (
        <MenuItem key={option.value} value={option.value}>
          {withCount(text(option.value), option.count)}
        </MenuItem>
      ))}
    </TextField>
  );
}

// Igual que el anterior, pero permite escribir para buscar
function SearchFilter({
  label,
  width,
  value,
  options,
  disabled,
  onChange,
  text = (v) => v,
}: FilterProps) {
  const list = keepSelected(options, value);

  return (
    <Autocomplete
      size="small"
      sx={{ minWidth: width }}
      options={list}
      disabled={disabled}
      filterOptions={limitOptions}
      value={list.find((option) => option.value === value) ?? null}
      isOptionEqualToValue={(option, selected) =>
        option.value === selected.value
      }
      getOptionLabel={(option) => withCount(text(option.value), option.count)}
      onChange={(_, option) => onChange(option?.value ?? "")}
      renderInput={(params) => <TextField {...params} label={label} />}
    />
  );
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: "no-store", signal });
  if (response.status === 401)
    throw new Error("Tu sesión venció. Vuelve a iniciar sesión.");
  if (!response.ok) throw new Error("No se pudieron consultar los pedidos.");
  return response.json();
}

// Descarga el Excel con los pedidos que cumplen los filtros
async function downloadExcel(query: string, name: string) {
  const response = await fetch(`/api/orders/export?${query}`, {
    cache: "no-store",
  });
  if (response.status === 401)
    throw new Error("Tu sesión venció. Vuelve a iniciar sesión.");
  if (!response.ok) throw new Error("No se pudo generar el Excel.");

  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const toQuery = (filters: OrderFilters) =>
  new URLSearchParams(
    Object.entries(filters).map(([key, value]) => [key, String(value)]),
  ).toString();

export default function OrdersPanel() {
  const [options, setOptions] = useState<{
    query: string;
    data: FilterOptions;
  } | null>(null);
  const [filters, setFilters] = useState<OrderFilters | null>(null); // null hasta conocer los meses
  const [searchText, setSearchText] = useState("");
  const [result, setResult] = useState<{
    query: string;
    data: OrderPage;
  } | null>(null);
  const [failure, setFailure] = useState<{
    query: string;
    message: string;
  } | null>(null);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // Al abrir usa los filtros de la dirección (enlace del dashboard) o el mes más reciente
  useEffect(() => {
    const controller = new AbortController();
    getJson<FilterOptions>("/api/orders/filters", controller.signal)
      .then((data) => {
        const params = new URLSearchParams(window.location.search);
        const linked = orderFiltersSchema.safeParse(Object.fromEntries(params));
        setFilters(
          params.size && linked.success
            ? linked.data
            : { ...EMPTY_FILTERS, month: data.months[0]?.value ?? "" },
        );
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted)
          setFailure({ query: "", message: error.message });
      });
    return () => controller.abort();
  }, []);

  const query = filters ? toQuery(filters) : "";
  // Las listas no cambian al pasar de página
  const optionsQuery = filters ? toQuery({ ...filters, page: 0 }) : "";

  // Actualiza las listas según los filtros elegidos
  useEffect(() => {
    if (!optionsQuery) return;
    const controller = new AbortController();
    getJson<FilterOptions>(
      `/api/orders/filters?${optionsQuery}`,
      controller.signal,
    )
      .then((data) => setOptions({ query: optionsQuery, data }))
      .catch((error: Error) => {
        if (!controller.signal.aborted)
          setFailure({ query: optionsQuery, message: error.message });
      });
    return () => controller.abort();
  }, [optionsQuery]);

  // Consulta cada vez que cambian los filtros; cancela la consulta anterior
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    getJson<OrderPage>(`/api/orders?${query}`, controller.signal)
      .then((data) => {
        setResult({ query, data });
        setFailure(null);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted)
          setFailure({ query, message: error.message });
      });
    return () => controller.abort();
  }, [query]);

  const error =
    failure && (failure.query === query || failure.query === optionsQuery)
      ? failure.message
      : null;
  const loading = !error && (!query || result?.query !== query);
  const data = result?.query === query ? result.data : null;
  // Mientras se actualizan las listas no se puede elegir (salvo que hayan fallado)
  const updating =
    options?.query !== optionsQuery && failure?.query !== optionsQuery;

  // Al cambiar un filtro se vuelve a la primera página
  function change(values: Partial<OrderFilters>) {
    setFilters((current) => current && { ...current, page: 0, ...values });
  }

  async function exportExcel() {
    if (!filters) return;
    setExporting(true);
    setExportError(null);
    try {
      await downloadExcel(
        optionsQuery,
        `pedidos_${filters.month || "todos"}.xlsx`,
      );
    } catch (error) {
      setExportError((error as Error).message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <Stack
        direction="row"
        sx={{ justifyContent: "space-between", alignItems: "center", mb: 3 }}
      >
        <Typography variant="h4" sx={{ fontWeight: 700 }}>
          Pedidos
        </Typography>
        <Button
          variant="contained"
          loading={exporting}
          loadingPosition="start"
          disabled={!data?.total}
          onClick={exportExcel}
        >
          {exporting ? "Generando Excel..." : "Exportar a Excel"}
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {exportError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {exportError}
        </Alert>
      )}

      {filters && options && (
        <Paper elevation={2} sx={{ p: 2, borderRadius: 3, mb: 2 }}>
          <Stack
            direction="row"
            useFlexGap
            spacing={2}
            sx={{ flexWrap: "wrap" }}
          >
            <SelectFilter
              label="Mes"
              width={180}
              disabled={updating}
              value={filters.month}
              options={options.data.months}
              onChange={(month) => change({ month })}
            />
            <SelectFilter
              label="Observación"
              width={300}
              disabled={updating}
              value={filters.observation}
              options={options.data.observations}
              text={observationLabel}
              onChange={(value) =>
                change({ observation: value as OrderFilters["observation"] })
              }
            />
            <SelectFilter
              label="Motivo de fallo"
              width={280}
              disabled={updating}
              value={filters.motive}
              options={options.data.motives}
              onChange={(motive) => change({ motive })}
            />
            <SearchFilter
              label="Cliente"
              width={320}
              disabled={updating}
              value={filters.client}
              options={options.data.clients}
              onChange={(client) => change({ client })}
            />
            <SearchFilter
              label="Distrito"
              width={360}
              disabled={updating}
              value={filters.location}
              options={options.data.locations}
              text={locationLabel}
              onChange={(location) => change({ location })}
            />
            <TextField
              size="small"
              label="ID o código (Enter)"
              sx={{ minWidth: 220 }}
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                if (!e.target.value && filters.search) change({ search: "" });
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                // La búsqueda por ID o código no combina con los demás filtros
                setFilters({ ...EMPTY_FILTERS, search: searchText.trim() });
              }}
            />
          </Stack>
        </Paper>
      )}

      <Paper
        elevation={2}
        sx={{ borderRadius: 3, height: "70vh", minHeight: 400 }}
      >
        <DataGrid
          rows={data?.rows ?? []}
          columns={columns}
          getRowId={(row) => row.idPaquete}
          loading={loading}
          paginationMode="server"
          rowCount={data?.total ?? result?.data.total ?? 0}
          paginationModel={{ page: filters?.page ?? 0, pageSize: PAGE_SIZE }}
          onPaginationModelChange={({ page }) =>
            setFilters((current) => current && { ...current, page })
          }
          pageSizeOptions={[PAGE_SIZE]}
          disableColumnSorting
          disableColumnFilter
          disableRowSelectionOnClick
          localeText={esES.components.MuiDataGrid.defaultProps.localeText}
        />
      </Paper>
    </>
  );
}
