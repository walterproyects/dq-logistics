import ExcelJS from "exceljs";
import { OBSERVATIONS, type OrderFilters } from "../domain/order-filters";
import {
  readOrdersInBlocks,
  type OrderExportRow,
} from "../repositories/orders-query.repository";

// Una hoja de Excel admite 1 048 576 filas, incluida la cabecera
const ROWS_PER_SHEET = 1_048_575;

const COLUMNS: {
  header: string;
  width: number;
  value: (row: OrderExportRow) => ExcelJS.CellValue;
  format?: string;
}[] = [
  { header: "ID", width: 12, value: (r) => Number(r.id_paquete) },
  { header: "Código", width: 22, value: (r) => r.cod_paquete },
  {
    header: "Fecha",
    width: 12,
    value: (r) => r.fecha_filtro && new Date(`${r.fecha_filtro}T00:00:00Z`),
    format: "dd/mm/yyyy",
  },
  { header: "Cliente", width: 34, value: (r) => r.cliente },
  { header: "Estado", width: 24, value: (r) => r.estado_actual },
  { header: "Diferencia días", width: 15, value: (r) => r.diferencia_dias },
  { header: "Intentos", width: 10, value: (r) => r.intentos_entrega },
  { header: "Motivo 1", width: 28, value: (r) => r.motivo_fallido1 },
  { header: "Motivo 2", width: 28, value: (r) => r.motivo_fallido2 },
  { header: "Departamento", width: 18, value: (r) => r.departamento },
  { header: "Provincia", width: 22, value: (r) => r.provincia },
  { header: "Distrito", width: 28, value: (r) => r.distrito },
  { header: "Tipo ubigeo", width: 14, value: (r) => r.tipo_ubigeo },
  { header: "Comprador", width: 34, value: (r) => r.comprador },
  { header: "Teléfono", width: 16, value: (r) => r.telefono, format: "@" },
  {
    header: "Teléfono válido",
    width: 15,
    value: (r) => (r.telefono_valido ? "Sí" : "No"),
  },
  {
    header: "Observaciones",
    width: 45,
    value: (r) =>
      r.observaciones
        .map((mark) => OBSERVATIONS[mark as keyof typeof OBSERVATIONS] ?? mark)
        .join(", "),
  },
];

// Escribe en un archivo los pedidos que cumplen los filtros
export async function writeOrdersExcel(
  filters: OrderFilters,
  path: string,
): Promise<void> {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    filename: path,
    useStyles: true,
    useSharedStrings: false,
  });

  let sheets = 0;
  let rowsInSheet = 0;

  function addSheet() {
    sheets += 1;
    rowsInSheet = 0;
    const sheet = workbook.addWorksheet(
      sheets === 1 ? "Pedidos" : `Pedidos ${sheets}`,
      {
        views: [{ state: "frozen", ySplit: 1 }],
      },
    );
    sheet.columns = COLUMNS.map(({ header, width, format }) => ({
      header,
      width,
      style: format ? { numFmt: format } : {},
    }));
    sheet.getRow(1).font = { bold: true };
    return sheet;
  }

  let sheet = addSheet();

  await readOrdersInBlocks(filters, (rows) => {
    for (const row of rows) {
      if (rowsInSheet === ROWS_PER_SHEET) {
        sheet.commit();
        sheet = addSheet();
      }
      sheet.addRow(COLUMNS.map((column) => column.value(row))).commit();
      rowsInSheet += 1;
    }
  });

  sheet.commit();
  await workbook.commit();
}
