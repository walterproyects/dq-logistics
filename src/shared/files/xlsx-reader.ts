// Lee la primera hoja de un .xlsx por partes, sin cargar la hoja entera en memoria.
// Un .xlsx es un ZIP con archivos XML.
import type { Readable } from "node:stream";
import { SaxesParser } from "saxes";
import yauzl, { type Entry, type ZipFile } from "yauzl";

export class InvalidFileError extends Error {}

type Entries = Map<string, Entry>;

function openZip(path: string): Promise<{ zip: ZipFile; entries: Entries }> {
  return new Promise((resolve, reject) => {
    yauzl.open(path, { lazyEntries: true, autoClose: false }, (error, zip) => {
      if (error || !zip)
        return reject(new InvalidFileError("El archivo no es un .xlsx válido"));
      const entries: Entries = new Map();
      zip.on("entry", (entry: Entry) => {
        entries.set(entry.fileName, entry);
        zip.readEntry();
      });
      zip.on("end", () => resolve({ zip, entries }));
      zip.on("error", () =>
        reject(new InvalidFileError("El archivo no es un .xlsx válido")),
      );
      zip.readEntry();
    });
  });
}

function openEntry(zip: ZipFile, entry: Entry): Promise<Readable> {
  return new Promise((resolve, reject) => {
    zip.openReadStream(entry, (error, stream) =>
      error || !stream ? reject(error) : resolve(stream),
    );
  });
}

async function parseXml(zip: ZipFile, entry: Entry, parser: SaxesParser) {
  const stream = await openEntry(zip, entry);
  stream.setEncoding("utf8");
  for await (const chunk of stream) parser.write(chunk as string);
  parser.close();
}

// Los textos del libro se guardan aparte; las celdas solo apuntan a su posición
async function readSharedStrings(
  zip: ZipFile,
  entry: Entry | undefined,
): Promise<string[]> {
  const strings: string[] = [];
  if (!entry) return strings;

  const parser = new SaxesParser();
  let current = "";
  let inText = false;
  let inPhonetic = false;

  parser.on("opentag", (tag) => {
    if (tag.name === "si") current = "";
    else if (tag.name === "rPh") inPhonetic = true;
    else if (tag.name === "t") inText = !inPhonetic;
  });
  parser.on("text", (text) => {
    if (inText) current += text;
  });
  parser.on("closetag", (tag) => {
    if (tag.name === "t") inText = false;
    else if (tag.name === "rPh") inPhonetic = false;
    else if (tag.name === "si") strings.push(current);
  });

  await parseXml(zip, entry, parser);
  return strings;
}

async function findFirstSheet(zip: ZipFile, entries: Entries): Promise<Entry> {
  const workbook = entries.get("xl/workbook.xml");
  const rels = entries.get("xl/_rels/workbook.xml.rels");
  if (!workbook || !rels)
    throw new InvalidFileError("El archivo no es un libro de Excel");

  let sheetId: string | undefined;
  const workbookParser = new SaxesParser();
  workbookParser.on("opentag", (tag) => {
    if (tag.name === "sheet") sheetId ??= tag.attributes["r:id"] as string;
  });
  await parseXml(zip, workbook, workbookParser);

  let target: string | undefined;
  const relsParser = new SaxesParser();
  relsParser.on("opentag", (tag) => {
    if (tag.name === "Relationship" && tag.attributes.Id === sheetId)
      target = tag.attributes.Target as string;
  });
  await parseXml(zip, rels, relsParser);

  const path = target?.startsWith("/") ? target.slice(1) : `xl/${target}`;
  const sheet = entries.get(path);
  if (!sheet) throw new InvalidFileError("No se encontró la primera hoja");
  return sheet;
}

// "AB12" -> 27 (índice de columna que empieza en 0)
function columnIndex(reference: string): number {
  let index = 0;
  for (let i = 0; i < reference.length; i++) {
    const code = reference.charCodeAt(i) - 64;
    if (code < 1 || code > 26) break;
    index = index * 26 + code;
  }
  return index - 1;
}

export type SheetRow = (string | null)[];

/** Entrega las filas de la primera hoja, incluida la de encabezados. */
export async function* readRows(path: string): AsyncGenerator<SheetRow> {
  const { zip, entries } = await openZip(path);

  try {
    const sheet = await findFirstSheet(zip, entries);
    const strings = await readSharedStrings(
      zip,
      entries.get("xl/sharedStrings.xml"),
    );

    const parser = new SaxesParser();
    let ready: SheetRow[] = [];
    let row: SheetRow = [];
    let column = 0;
    let lastRow = 0;
    let type = "";
    let value = "";
    let inValue = false;

    parser.on("opentag", (tag) => {
      if (tag.name === "row") {
        row = [];
        // El XML puede omitir filas vacías; se rellenan para no perder la numeración
        const number = Number(tag.attributes.r ?? lastRow + 1);
        while (lastRow + 1 < number && number <= 1_048_576) {
          ready.push([]);
          lastRow++;
        }
        lastRow++;
      } else if (tag.name === "c") {
        const reference = tag.attributes.r as string | undefined;
        column = reference ? columnIndex(reference) : row.length;
        type = (tag.attributes.t as string | undefined) ?? "";
        value = "";
      } else if (tag.name === "v" || tag.name === "t") inValue = true;
    });
    parser.on("text", (text) => {
      if (inValue) value += text;
    });
    parser.on("closetag", (tag) => {
      if (tag.name === "v" || tag.name === "t") inValue = false;
      else if (tag.name === "c") {
        row[column] =
          value === ""
            ? null
            : type === "s"
              ? (strings[Number(value)] ?? null)
              : value;
      } else if (tag.name === "row") ready.push(row);
    });

    const stream = await openEntry(zip, sheet);
    stream.setEncoding("utf8");
    for await (const chunk of stream) {
      parser.write(chunk as string);
      const rows = ready;
      ready = [];
      yield* rows;
    }
    parser.close();
    yield* ready;
  } finally {
    zip.close();
  }
}
