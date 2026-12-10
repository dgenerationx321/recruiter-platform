import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { type Column, safeCell } from '../domain/export-sheets';

/** One sheet being filled row by row, then written out as an .xlsx file. */
export class SheetBuilder<T> {
  private readonly book = new ExcelJS.Workbook();
  private readonly sheet: ExcelJS.Worksheet;

  constructor(
    title: string,
    private readonly columns: Column<T>[],
  ) {
    this.book.creator = 'Recruit Platform';
    this.book.created = new Date();
    this.sheet = this.book.addWorksheet(
      title.replace(/[*?:\\/[\]]/g, ' ').slice(0, 31) || 'Export',
      {
        views: [{ state: 'frozen', ySplit: 1 }],
      },
    );
    this.sheet.columns = columns.map((c) => ({ header: c.header, width: c.width }));
    this.sheet.getRow(1).font = { bold: true };
    this.sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  }

  add(rows: T[]): void {
    for (const row of rows) {
      const added = this.sheet.addRow(this.columns.map((c) => safeCell(c.value(row))));
      added.eachCell((cell) => {
        if (cell.value instanceof Date) cell.numFmt = 'dd-mmm-yyyy';
      });
    }
  }

  async toBuffer(): Promise<Buffer> {
    return Buffer.from(await this.book.xlsx.writeBuffer());
  }
}

/** Makes sheet builders; a seam for tests. */
@Injectable()
export class XlsxWriter {
  sheet<T>(title: string, columns: Column<T>[]): SheetBuilder<T> {
    return new SheetBuilder(title, columns);
  }
}
