import { zipSync } from 'fflate';
import { sheetRows } from './sheet-rows';
import { ImportFileError, readZipEntries } from './zip-entries';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('readZipEntries', () => {
  it('unpacks resumes, reports other files and ignores folders and system files', () => {
    const zip = Buffer.from(
      zipSync({
        'cvs/Riya Sharma.pdf': bytes('%PDF-1.7 riya'),
        'cvs/notes.txt': bytes('hello'),
        'cvs/empty.docx': new Uint8Array(0),
        '__MACOSX/cvs/._Riya Sharma.pdf': bytes('junk'),
        'cvs/.DS_Store': bytes('junk'),
      }),
    );
    const entries = readZipEntries(zip);
    expect(entries.map((e) => [e.name, e.skipReason])).toEqual([
      ['Riya Sharma.pdf', null],
      ['notes.txt', 'Not a PDF, DOCX or DOC file'],
      ['empty.docx', 'Empty file'],
    ]);
    expect(entries[0]?.bytes?.toString()).toBe('%PDF-1.7 riya');
  });

  it('refuses a file that is not a zip', () => {
    expect(() => readZipEntries(Buffer.from('not a zip'))).toThrow(ImportFileError);
  });
});

describe('sheetRows', () => {
  it('finds the header row, maps columns by name and drops blank rows', () => {
    const rows = sheetRows([
      ['Candidates for Acme'],
      ['Email', 'Full name *', 'Something else', 'Skills'],
      ['riya@example.com', 'Riya Sharma', 'x', 'Java, Kafka'],
      [null, '  ', null, null],
      [null, 'Arjun', null, null],
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      rowNo: 3,
      values: { fullName: 'Riya Sharma', email: 'riya@example.com', skills: 'Java, Kafka' },
    });
    expect(rows[0]?.values.phone).toBeNull();
    expect(rows[1]?.rowNo).toBe(5);
  });

  it('needs a Full name column', () => {
    expect(() => sheetRows([['Name', 'Email']])).toThrow(/Full name/);
  });
});
