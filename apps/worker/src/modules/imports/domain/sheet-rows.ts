import {
  type ImportCell,
  type ImportColumnKey,
  importHeaderMap,
  IMPORT_COLUMNS,
  IMPORT_LIMITS,
} from '@recruit/contracts';
import { ImportFileError } from './zip-entries';

/** One data row, keyed by template column, with its row number in the sheet. */
export interface SheetRow {
  rowNo: number;
  values: Record<ImportColumnKey, ImportCell>;
}

const REQUIRED_HEADERS = IMPORT_COLUMNS.filter((c) => c.required).map((c) => c.header);

/**
 * Turns the first sheet's cells into rows by template column. The header row is the first row
 * that has a "Full name" column, so a title line above it is fine. Blank rows are dropped.
 */
export function sheetRows(cells: ImportCell[][]): SheetRow[] {
  const headerIndex = cells.findIndex((row) =>
    [...importHeaderMap(row).values()].includes('fullName'),
  );
  if (headerIndex === -1) {
    throw new ImportFileError(
      `No header row with ${REQUIRED_HEADERS.map((h) => `"${h}"`).join(', ')} was found. Use the template.`,
    );
  }
  const header = importHeaderMap(cells[headerIndex] ?? []);
  const rows: SheetRow[] = [];
  for (let i = headerIndex + 1; i < cells.length; i += 1) {
    const raw = cells[i] ?? [];
    if (raw.every((cell) => cell === null || String(cell).trim() === '')) continue;
    const values = Object.fromEntries(IMPORT_COLUMNS.map((c) => [c.key, null])) as Record<
      ImportColumnKey,
      ImportCell
    >;
    header.forEach((key, column) => {
      values[key] = raw[column] ?? null;
    });
    rows.push({ rowNo: i + 1, values });
    if (rows.length > IMPORT_LIMITS.rows) {
      throw new ImportFileError(
        `The sheet has more than ${IMPORT_LIMITS.rows.toLocaleString('en-IN')} rows. Split it.`,
      );
    }
  }
  return rows;
}
