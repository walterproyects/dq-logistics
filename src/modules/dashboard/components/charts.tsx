"use client";

import type { ReactNode } from "react";
import { Box, Paper, Stack, Tooltip, Typography } from "@mui/material";
import { BarChart } from "@mui/x-charts/BarChart";
import { PieChart } from "@mui/x-charts/PieChart";
import { CATEGORIES } from "../domain/dashboard";

const BLUE = "#2a78d6";
const GRAY = "#c3c2b7"; // lo que no está elegido
// Un color fijo por categoría, en el mismo orden siempre
const CATEGORY_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100"];

export const number = (value: number) => value.toLocaleString("es-PE");
export const percent = (part: number, total: number) =>
  total ? (part * 100) / total : 0;
export const percentText = (part: number, total: number) =>
  `${percent(part, total).toFixed(2)}%`;

export interface ChartRow {
  key: string; // valor que se filtra al hacer clic
  name: string;
  value: number;
  detail: string;
}

export function Card({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Paper elevation={2} sx={{ p: 2, borderRadius: 3, minWidth: 0 }}>
      <Stack
        direction="row"
        sx={{ justifyContent: "space-between", alignItems: "center", gap: 1 }}
      >
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          {title}
        </Typography>
        {action}
      </Stack>
      {hint && (
        <Typography variant="body2" color="text.secondary">
          {hint}
        </Typography>
      )}
      {children}
    </Paper>
  );
}

export function Indicator({
  label,
  help,
  value,
  notes,
}: {
  label: string;
  help: string; // cómo se calcula
  value: string;
  notes: { text: string; color?: string }[];
}) {
  return (
    <Tooltip title={help} arrow>
      <Paper elevation={2} tabIndex={0} sx={{ p: 2, borderRadius: 3 }}>
        <Typography variant="body2" color="text.secondary">
          {label} ⓘ
        </Typography>
        <Typography variant="h4" sx={{ fontWeight: 700, my: 0.5 }}>
          {value}
        </Typography>
        {notes.map((note) => (
          <Typography
            key={note.text}
            variant="body2"
            sx={{ color: note.color ?? "text.secondary" }}
          >
            {note.text}
          </Typography>
        ))}
      </Paper>
    </Tooltip>
  );
}

const Empty = () => (
  <Typography color="text.secondary" sx={{ py: 4 }}>
    Sin datos para estos filtros.
  </Typography>
);

// Resalta la barra elegida y deja en gris las demás
const barColors = (rows: ChartRow[], selected: string) => ({
  type: "ordinal" as const,
  values: rows.map((row) => row.key),
  colors: rows.map((row) => (!selected || row.key === selected ? BLUE : GRAY)),
});

interface BarsProps {
  rows: ChartRow[];
  label: string;
  selected: string;
  onSelect: (key: string) => void;
  format?: (value: number) => string;
}

// Barras horizontales: una fila por nombre
export function RankingChart({
  rows,
  label,
  selected,
  onSelect,
  format = number,
}: BarsProps) {
  if (rows.length === 0) return <Empty />;
  const names = new Map(rows.map((row) => [row.key, row.name]));

  return (
    <BarChart
      layout="horizontal"
      height={rows.length * 32 + 50}
      yAxis={[
        {
          scaleType: "band",
          data: rows.map((row) => row.key),
          valueFormatter: (key: string) => names.get(key) ?? key,
          colorMap: barColors(rows, selected),
          width: 230,
        },
      ]}
      xAxis={[{ valueFormatter: (value: number) => format(value) }]}
      series={[
        {
          label,
          data: rows.map((row) => row.value),
          valueFormatter: (_, { dataIndex }) => rows[dataIndex]?.detail ?? "",
        },
      ]}
      grid={{ vertical: true }}
      borderRadius={4}
      hideLegend
      // Se puede hacer clic en cualquier punto de la fila, no solo en la barra
      onAxisClick={(_, item) => item && onSelect(rows[item.dataIndex].key)}
      sx={{ cursor: "pointer" }}
    />
  );
}

// Barras verticales para años, meses o días
export function TimeChart({ rows, label, selected, onSelect }: BarsProps) {
  if (rows.length === 0) return <Empty />;
  const names = new Map(rows.map((row) => [row.key, row.name]));

  return (
    <BarChart
      height={280}
      xAxis={[
        {
          scaleType: "band",
          data: rows.map((row) => row.key),
          valueFormatter: (key: string) => names.get(key) ?? key,
          colorMap: barColors(rows, selected),
        },
      ]}
      yAxis={[{ width: 60 }]}
      series={[
        {
          label,
          data: rows.map((row) => row.value),
          valueFormatter: (_, { dataIndex }) => rows[dataIndex]?.detail ?? "",
        },
      ]}
      grid={{ horizontal: true }}
      borderRadius={4}
      hideLegend
      onAxisClick={(_, item) => item && onSelect(rows[item.dataIndex].key)}
      sx={{ cursor: "pointer" }}
    />
  );
}

// Dona por categoría de motivo, con la leyenda como botones
export function CategoryDonut({
  rows,
  selected,
  onSelect,
}: {
  rows: { category: string; count: number }[];
  selected: string;
  onSelect: (category: string) => void;
}) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (total === 0) return <Empty />;

  const slices = rows.map((row) => ({
    id: row.category,
    label: row.category,
    value: row.count,
    color:
      !selected || row.category === selected
        ? CATEGORY_COLORS[CATEGORIES.indexOf(row.category)]
        : GRAY,
  }));

  return (
    <Stack
      direction="row"
      useFlexGap
      spacing={2}
      sx={{ flexWrap: "wrap", alignItems: "center", pt: 1 }}
    >
      <Box sx={{ width: 220, cursor: "pointer" }}>
        <PieChart
          width={220}
          height={220}
          series={[
            {
              data: slices,
              innerRadius: 60,
              paddingAngle: 1,
              cornerRadius: 3,
              valueFormatter: (slice) =>
                `${number(slice.value)} (${percentText(slice.value, total)})`,
            },
          ]}
          onItemClick={(_, item) => onSelect(rows[item.dataIndex].category)}
          hideLegend
        />
      </Box>
      <Stack spacing={0.5}>
        {slices.map((slice) => (
          <Box
            key={slice.id}
            component="button"
            type="button"
            onClick={() => onSelect(slice.id)}
            aria-pressed={selected === slice.id}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              p: 0.75,
              border: 0,
              borderRadius: 1,
              bgcolor:
                selected === slice.id ? "action.selected" : "transparent",
              cursor: "pointer",
              font: "inherit",
              textAlign: "left",
              "&:hover": { bgcolor: "action.hover" },
            }}
          >
            <Box
              sx={{
                width: 12,
                height: 12,
                borderRadius: 0.5,
                bgcolor: slice.color,
              }}
            />
            <Typography variant="body2">
              {slice.label}: {number(slice.value)} (
              {percentText(slice.value, total)})
            </Typography>
          </Box>
        ))}
      </Stack>
    </Stack>
  );
}
