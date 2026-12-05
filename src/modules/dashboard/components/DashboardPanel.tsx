"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Autocomplete,
  Box,
  Breadcrumbs,
  Button,
  Chip,
  LinearProgress,
  Link,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import {
  CONTRACT_TARGET,
  INTERNAL_TARGET,
  MIN_ORDERS_FOR_RATE,
  NO_FILTERS,
  RETRY_COST,
  type DashboardData,
  type DashboardFilters,
  type Ranking,
} from "../domain/dashboard";
import {
  Card,
  CategoryDonut,
  Indicator,
  number,
  percent,
  percentText,
  RankingChart,
  TimeChart,
} from "./charts";

const MONTHS = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Oct",
  "Nov",
  "Dic",
];

// "2026-03-15" -> "15 Mar 2026"
function periodName(period: string) {
  const [year, month, day] = period.split("-");
  return [day, month && MONTHS[Number(month) - 1], year]
    .filter(Boolean)
    .join(" ");
}

// Texto corto bajo cada barra
function barName(period: string) {
  const [year, month, day] = period.split("-");
  if (day) return String(Number(day));
  return month ? `${MONTHS[Number(month) - 1]} ${year.slice(2)}` : year;
}

// "LIMA|LIMA|MIRAFLORES" -> "MIRAFLORES (LIMA)"
function districtName(location: string) {
  const [, province, district] = location.split("|");
  return `${district} (${province || "?"})`;
}

const failureDetail = (row: { failed: number; total: number }) =>
  `${number(row.failed)} con fallo de ${number(row.total)} (${percentText(row.failed, row.total)})`;

// "▲ 0.45 puntos vs Set 2026"
function change(
  current: number,
  before: number,
  month: string,
  higherIsBetter: boolean,
) {
  const difference = current - before;
  const good = difference === 0 || difference > 0 === higherIsBetter;
  return {
    text: `${difference >= 0 ? "▲" : "▼"} ${Math.abs(difference).toFixed(2)} puntos vs ${periodName(month)}`,
    color: good ? "success.main" : "error.main",
  };
}

function target(delivery: number, goal: number, name: string) {
  const ok = delivery >= goal;
  return {
    text: `${ok ? "✓" : "✗"} ${name} ${goal}%`,
    color: ok ? "success.main" : "error.main",
  };
}

export default function DashboardPanel() {
  const router = useRouter();
  const [filters, setFilters] = useState<DashboardFilters>(NO_FILTERS);
  const [result, setResult] = useState<{
    query: string;
    data: DashboardData;
  } | null>(null);
  const [failure, setFailure] = useState<{
    query: string;
    message: string;
  } | null>(null);
  const [districtMode, setDistrictMode] = useState<"count" | "rate">("count");

  const query = new URLSearchParams(filters).toString();

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/dashboard?${query}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 401)
          throw new Error("Tu sesión venció. Vuelve a iniciar sesión.");
        if (!response.ok) throw new Error("No se pudo cargar el dashboard.");
        setResult({ query, data: await response.json() });
        setFailure(null);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted)
          setFailure({ query, message: error.message });
      });
    return () => controller.abort();
  }, [query]);

  const error = failure?.query === query ? failure.message : null;
  const loading = !error && result?.query !== query;
  const data = result?.data;

  const set = (values: Partial<DashboardFilters>) =>
    setFilters((current) => ({ ...current, ...values }));
  // Un segundo clic sobre lo elegido quita el filtro
  const toggle = (key: keyof DashboardFilters, value: string) =>
    setFilters((current) => ({
      ...current,
      [key]: current[key] === value ? "" : value,
    }));

  // Clic en una barra de tiempo: baja de nivel; en el día elegido, vuelve al mes
  const selectPeriod = (period: string) =>
    set({ period: period === filters.period ? period.slice(0, 7) : period });

  // Pedidos filtra por mes, cliente, distrito y motivo
  function openOrders() {
    const month = filters.period.length >= 7 ? filters.period.slice(0, 7) : "";
    const { client, location, motive } = filters;
    router.push(
      `/pedidos?${new URLSearchParams({ month, client, location, motive })}`,
    );
  }
  const notInOrders = [
    filters.period.length === 4 && "año",
    filters.period.length === 10 && "día",
    filters.category && "categoría",
  ].filter(Boolean);

  // Ruta de tiempo: Todo > 2026 > Mar 2026 > 15 Mar 2026
  const path = [4, 7, 10]
    .filter((length) => filters.period.length >= length)
    .map((length) => filters.period.slice(0, length));

  const chips = [
    { key: "period", text: filters.period && periodName(filters.period) },
    { key: "client", text: filters.client },
    {
      key: "location",
      text: filters.location && districtName(filters.location),
    },
    { key: "category", text: filters.category },
    { key: "motive", text: filters.motive },
  ].filter((chip) => chip.text) as {
    key: keyof DashboardFilters;
    text: string;
  }[];

  const summary = data?.summary;
  const previous = data?.previous;
  const delivery = summary ? percent(summary.delivered, summary.total) : 0;
  // Si solo se miran pedidos con un motivo de fallo, comparar con la meta no tiene sentido
  const onlyFailures = Boolean(filters.motive || filters.category);
  const districts: Ranking[] =
    (districtMode === "count"
      ? data?.districtsByCount
      : data?.districtsByRate) ?? [];
  const timeLevel = data?.timeline[0]?.period.length;
  const timeTitle = timeLevel === 10 ? "día" : timeLevel === 7 ? "mes" : "año";
  const twoColumns = {
    display: "grid",
    gap: 2,
    gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
  };

  return (
    <Stack spacing={2}>
      <Stack
        direction="row"
        useFlexGap
        spacing={2}
        sx={{ flexWrap: "wrap", justifyContent: "space-between" }}
      >
        <Typography variant="h4" sx={{ fontWeight: 700 }}>
          Dashboard
        </Typography>
        <Stack sx={{ alignItems: "flex-end" }}>
          <Button variant="contained" onClick={openOrders}>
            Ver estos pedidos
          </Button>
          {notInOrders.length > 0 && (
            <Typography variant="caption" color="text.secondary">
              Pedidos no filtra por {notInOrders.join(" ni ")}
            </Typography>
          )}
        </Stack>
      </Stack>

      <Stack
        direction="row"
        useFlexGap
        spacing={1}
        sx={{ flexWrap: "wrap", alignItems: "center" }}
      >
        <Autocomplete
          size="small"
          sx={{ width: 320 }}
          options={data?.clientOptions ?? []}
          value={filters.client || null}
          onChange={(_, client) => set({ client: client ?? "" })}
          renderInput={(params) => <TextField {...params} label="Cliente" />}
        />
        {chips.map((chip) => (
          <Chip
            key={chip.key}
            label={chip.text}
            color="primary"
            onDelete={() => set({ [chip.key]: "" })}
          />
        ))}
        {chips.length > 0 ? (
          <Button size="small" onClick={() => setFilters(NO_FILTERS)}>
            Limpiar todo
          </Button>
        ) : (
          <Typography variant="body2" color="text.secondary">
            Haz clic en cualquier gráfico para filtrar
          </Typography>
        )}
      </Stack>

      <Box sx={{ height: 4 }}>{loading && <LinearProgress />}</Box>
      {error && <Alert severity="error">{error}</Alert>}

      {data && summary && (
        <Stack
          spacing={2}
          sx={{ opacity: loading ? 0.6 : 1, transition: "opacity .2s" }}
        >
          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            }}
          >
            <Indicator
              label="Pedidos"
              help="Pedidos que cumplen los filtros."
              value={number(summary.total)}
              notes={
                previous
                  ? [
                      {
                        text: `${number(previous.total)} en ${periodName(previous.month)}`,
                      },
                    ]
                  : []
              }
            />
            <Indicator
              label="Entregados (SLA)"
              help={`Entregados ÷ total. Incluye los entregados tras reintentos. Metas: ${CONTRACT_TARGET}% contractual y ${INTERNAL_TARGET}% interna. Fórmula por confirmar con la empresa.`}
              value={percentText(summary.delivered, summary.total)}
              notes={
                onlyFailures
                  ? [{ text: "Con filtro de motivo no se evalúa la meta" }]
                  : [
                      target(delivery, CONTRACT_TARGET, "Contrato"),
                      target(delivery, INTERNAL_TARGET, "Meta interna"),
                      ...(previous
                        ? [
                            change(
                              delivery,
                              percent(previous.delivered, previous.total),
                              previous.month,
                              true,
                            ),
                          ]
                        : []),
                    ]
              }
            />
            <Indicator
              label="Con intento fallido"
              help="Problema en la entrega: más de 1 intento o un fallo registrado, aunque luego se haya entregado."
              value={number(summary.failed)}
              notes={[
                {
                  text: `${percentText(summary.failed, summary.total)} del total`,
                },
                ...(previous
                  ? [
                      change(
                        percent(summary.failed, summary.total),
                        percent(previous.failed, previous.total),
                        previous.month,
                        false,
                      ),
                    ]
                  : []),
              ]}
            />
            <Indicator
              label="Datos incompletos o inválidos"
              help="Problema en el registro: sin cliente, teléfono vacío o inválido, ubicación incompleta, etc."
              value={number(summary.observed)}
              notes={[
                {
                  text: `${percentText(summary.observed, summary.total)} del total`,
                },
              ]}
            />
            <Indicator
              label="Costo referencial de reintentos"
              help={`Reintentos (intentos adicionales al primero) × USD ${RETRY_COST.reference}. La empresa indica entre USD ${RETRY_COST.min} y ${RETRY_COST.max} por reintento.`}
              value={`USD ${number(summary.retries * RETRY_COST.reference)}`}
              notes={[
                {
                  text: `${number(summary.retries)} reintentos × USD ${RETRY_COST.reference}`,
                },
                {
                  text: `Rango: USD ${number(Math.round(summary.retries * RETRY_COST.min))} a ${number(Math.round(summary.retries * RETRY_COST.max))}`,
                },
              ]}
            />
          </Box>

          <Card
            title={`Pedidos con fallo por ${timeTitle}`}
            hint="Haz clic en una barra para ver su detalle."
          >
            <Breadcrumbs sx={{ mt: 1 }}>
              {["", ...path].map((period) => (
                <Link
                  key={period}
                  component="button"
                  type="button"
                  underline="hover"
                  color={period === filters.period ? "text.primary" : "primary"}
                  onClick={() => set({ period })}
                >
                  {period ? periodName(period) : "Todo"}
                </Link>
              ))}
            </Breadcrumbs>
            <TimeChart
              label="Con fallo"
              selected={filters.period.length === 10 ? filters.period : ""}
              onSelect={selectPeriod}
              rows={data.timeline.map((row) => ({
                key: row.period,
                name: barName(row.period),
                value: row.failed,
                detail: failureDetail(row),
              }))}
            />
          </Card>

          <Box sx={twoColumns}>
            <Card
              title="Distritos con más fallos"
              hint={
                districtMode === "rate"
                  ? `Solo distritos con ${MIN_ORDERS_FOR_RATE} pedidos o más.`
                  : undefined
              }
              action={
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={districtMode}
                  onChange={(_, mode) => mode && setDistrictMode(mode)}
                >
                  <ToggleButton value="count">Cantidad</ToggleButton>
                  <ToggleButton value="rate">Porcentaje</ToggleButton>
                </ToggleButtonGroup>
              }
            >
              <RankingChart
                label="Con fallo"
                selected={filters.location}
                onSelect={(location) => toggle("location", location)}
                format={
                  districtMode === "rate" ? (value) => `${value}%` : undefined
                }
                rows={districts.map((row) => ({
                  key: row.value,
                  name: districtName(row.value),
                  value:
                    districtMode === "count"
                      ? row.failed
                      : percent(row.failed, row.total),
                  detail: failureDetail(row),
                }))}
              />
            </Card>

            <Card title="Clientes con más fallos">
              <RankingChart
                label="Con fallo"
                selected={filters.client}
                onSelect={(client) => toggle("client", client)}
                rows={data.clientRanking.map((row) => ({
                  key: row.value,
                  name: row.value,
                  value: row.failed,
                  detail: failureDetail(row),
                }))}
              />
            </Card>

            <Card
              title="Categorías de motivo"
              hint={`Además hay ${number(data.failedWithoutMotive)} pedidos con fallo sin motivo registrado.`}
            >
              <CategoryDonut
                rows={data.categories}
                selected={filters.category}
                onSelect={(category) =>
                  set({
                    category: filters.category === category ? "" : category,
                    motive: "",
                  })
                }
              />
            </Card>

            <Card title="Motivos de fallo">
              <RankingChart
                label="Registros"
                selected={filters.motive}
                onSelect={(motive) => toggle("motive", motive)}
                rows={data.motives.map((row) => ({
                  key: row.motive,
                  name: row.motive,
                  value: row.count,
                  detail: `${number(row.count)} registros`,
                }))}
              />
            </Card>
          </Box>

          <Card
            title="Comparación por mes"
            hint="Haz clic en un mes para ver sus días."
          >
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Mes</TableCell>
                    <TableCell align="right">Pedidos</TableCell>
                    <TableCell align="right">Entregados</TableCell>
                    <TableCell align="right">Con fallo</TableCell>
                    <TableCell align="right">Datos con error</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.months.map((row) => (
                    <TableRow
                      key={row.month}
                      hover
                      sx={{ cursor: "pointer" }}
                      selected={filters.period.startsWith(row.month)}
                      onClick={() =>
                        set({
                          period: filters.period === row.month ? "" : row.month,
                        })
                      }
                    >
                      <TableCell>
                        {periodName(row.month)}
                        {row.total < MIN_ORDERS_FOR_RATE && " (pocos datos)"}
                      </TableCell>
                      <TableCell align="right">{number(row.total)}</TableCell>
                      <TableCell align="right">
                        {percentText(row.delivered, row.total)}
                      </TableCell>
                      <TableCell align="right">
                        {percentText(row.failed, row.total)}
                      </TableCell>
                      <TableCell align="right">
                        {number(row.observed)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Card>
        </Stack>
      )}
    </Stack>
  );
}
