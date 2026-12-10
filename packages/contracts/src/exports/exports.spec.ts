import { exportFileName, exportProgress, ExportInvoicesRequestSchema } from './exports';

describe('exports', () => {
  it('reports progress only once the size is known', () => {
    expect(exportProgress({ status: 'queued', totalRows: null, processedRows: 0 })).toBeNull();
    expect(exportProgress({ status: 'running', totalRows: 200, processedRows: 50 })).toBe(25);
    expect(exportProgress({ status: 'running', totalRows: 10, processedRows: 10 })).toBe(99);
    expect(exportProgress({ status: 'completed', totalRows: 0, processedRows: 0 })).toBe(100);
  });

  it('names files after the label and day', () => {
    expect(exportFileName('Pipeline: Backend Engineer (Pune)', '2026-12-10')).toBe(
      'pipeline-backend-engineer-pune-2026-12-10.xlsx',
    );
    expect(exportFileName('!!!', '2026-12-10')).toBe('export-2026-12-10.xlsx');
  });

  it('defaults invoice filters to everything', () => {
    expect(ExportInvoicesRequestSchema.parse({})).toEqual({ status: null, clientOrgId: null });
  });
});
