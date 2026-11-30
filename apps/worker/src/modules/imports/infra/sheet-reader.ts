import { Injectable } from '@nestjs/common';
import type { ImportCell } from '@recruit/contracts';
import ExcelJS from 'exceljs';
import { ImportFileError } from '../domain/zip-entries';

/** Reads the first worksheet of an .xlsx file as plain cell values. */
@Injectable()
export class SheetReader {
  async read(bytes: Buffer): Promise<ImportCell[][]> {
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
    } catch {
      throw new ImportFileError('The Excel file could not be opened. Save it again as .xlsx.');
    }
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new ImportFileError('The Excel file has no sheets.');
    const rows: ImportCell[][] = [];
    sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      const cells: ImportCell[] = [];
      for (let c = 1; c <= sheet.columnCount; c += 1) cells.push(cellValue(row.getCell(c).value));
      rows[rowNumber - 1] = cells;
    });
    // eachRow skips trailing gaps; fill holes so indexes stay row numbers.
    return Array.from(rows, (r) => r ?? []);
  }
}

/** Text, a number, or null, whatever Excel stored (rich text, links, formulas, dates). */
export function cellValue(value: ExcelJS.CellValue): ImportCell {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if ('richText' in value) return value.richText.map((t) => t.text).join('');
  if ('hyperlink' in value) return cellValue(value.text);
  if ('formula' in value || 'sharedFormula' in value) {
    return cellValue((value as ExcelJS.CellFormulaValue).result);
  }
  if ('error' in value) return null;
  return null;
}
