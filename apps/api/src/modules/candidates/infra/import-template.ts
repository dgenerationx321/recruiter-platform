import { IMPORT_COLUMNS, IMPORT_LIMITS } from '@recruit/contracts';
import ExcelJS from 'exceljs';

const NOTES = [
  'One candidate per row. Keep the header row as it is; extra columns are ignored.',
  'Full name is required, and an email or a phone number.',
  'Rows whose email or phone is already in the database are skipped and reported as duplicates.',
  'Skills and the city are matched to our lists; names we do not know are listed in the report.',
  `Up to ${IMPORT_LIMITS.rows.toLocaleString('en-IN')} rows per file.`,
];

const HINTS: Partial<Record<(typeof IMPORT_COLUMNS)[number]['key'], string>> = {
  totalExpYears: 'Years; 5.5 is fine',
  currentCtcLakhs: 'Lakh rupees per year',
  expectedCtcLakhs: 'Lakh rupees per year',
  noticeDays: 'Days',
  skills: 'Separated by commas',
};

/**
 * The Excel template for bulk import: an empty Candidates sheet (so no example row can be
 * imported by mistake) and a guide sheet with each column explained and an example.
 */
export async function buildImportTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TalentBridge';

  const sheet = workbook.addWorksheet('Candidates', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = IMPORT_COLUMNS.map((c) => ({
    header: c.required ? `${c.header} *` : c.header,
    key: c.key,
    width: Math.max(16, c.header.length + 4),
  }));
  sheet.getRow(1).font = { bold: true };

  const guide = workbook.addWorksheet('How to fill');
  guide.columns = [
    { header: 'Column', width: 26 },
    { header: 'Required', width: 10 },
    { header: 'Example', width: 30 },
    { header: 'Notes', width: 30 },
  ];
  guide.getRow(1).font = { bold: true };
  for (const c of IMPORT_COLUMNS) {
    guide.addRow([c.header, c.required ? 'Yes' : '', c.example, HINTS[c.key] ?? '']);
  }
  guide.addRow([]);
  for (const note of NOTES) guide.addRow([`• ${note}`]);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
