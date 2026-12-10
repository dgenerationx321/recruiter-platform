import { detectImportType, detectResumeType, detectScanType, safeFileName } from './file-type';

const zip = (entries: string) =>
  Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(entries)]);

describe('detectResumeType', () => {
  it('recognises PDF, DOCX and DOC by their bytes', () => {
    expect(detectResumeType(Buffer.from('%PDF-1.7 ...'), 'cv.bin')?.ext).toBe('pdf');
    expect(detectResumeType(zip('...word/document.xml...'), 'cv.docx')?.ext).toBe('docx');
    const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    expect(detectResumeType(ole, 'CV.DOC')?.ext).toBe('doc');
  });

  it('rejects other files whatever their name says', () => {
    expect(detectResumeType(Buffer.from('MZ executable'), 'resume.pdf')).toBeNull();
    // A spreadsheet is a zip too, but has no Word document inside.
    expect(detectResumeType(zip('...xl/workbook.xml...'), 'resume.docx')).toBeNull();
    const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(detectResumeType(ole, 'sheet.xls')).toBeNull();
  });
});

describe('safeFileName', () => {
  it('drops paths and control characters and uses the detected extension', () => {
    expect(safeFileName('C:\\fakepath\\Riya CV.final.exe', 'pdf')).toBe('Riya CV.final.pdf');
    expect(safeFileName('../../etc/passwd', 'docx')).toBe('passwd.docx');
    expect(safeFileName('a"b\u0007c.pdf', 'pdf')).toBe('abc.pdf');
    expect(safeFileName('.pdf', 'pdf')).toBe('resume.pdf');
  });
});

describe('detectImportType', () => {
  it('needs zip bytes and the matching extension', () => {
    expect(detectImportType(zip('...xl/workbook.xml...'), 'Candidates.XLSX')).toBe('spreadsheet');
    expect(detectImportType(zip('riya.pdf'), 'resumes.zip')).toBe('resumes');
    expect(detectImportType(zip('riya.pdf'), 'sheet.xlsx')).toBeNull();
    expect(detectImportType(Buffer.from('a,b,c'), 'list.zip')).toBeNull();
    expect(detectImportType(zip('...xl/workbook.xml...'), 'book.xls')).toBeNull();
  });
});

describe('detectScanType', () => {
  it('reads PDF, JPEG and PNG from the bytes only', () => {
    expect(detectScanType(Buffer.from('%PDF-1.7 ...'))?.ext).toBe('pdf');
    expect(detectScanType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]))?.ext).toBe('jpg');
    expect(
      detectScanType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]))?.ext,
    ).toBe('png');
    expect(detectScanType(Buffer.from('<svg onload=alert(1)>'))).toBeNull();
  });
});
