import ExcelJS from 'exceljs';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

async function workbook(rows: (string | number | null)[][]): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Candidates');
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await book.xlsx.writeBuffer());
}

/** Zip bytes as far as the upload check goes: the local-file header. */
const ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('riya.pdf')]);

describe('Candidate imports (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let recruiterId: string;
  let screener: CookieJar;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const user = await ctx.createUser({ roleKey: 'recruiter' });
    recruiterId = user.id;
    recruiter = await ctx.signIn(user);
    screener = await ctx.signIn(await ctx.createUser({ roleKey: 'screener' }));
  });

  afterAll(async () => {
    await ctx.close();
  });

  const upload = (bytes: Buffer, name: string, jar = recruiter) =>
    jar.apply(ctx.http().post('/internal/candidate-imports')).attach('file', bytes, name);

  it('stores a sheet, queues the import and audits it', async () => {
    const xlsx = await workbook([
      ['Full name', 'Email'],
      ['Riya Sharma', 'riya@example.com'],
    ]);
    const res = await upload(xlsx, 'May batch.xlsx').expect(201);
    expect(res.body).toMatchObject({
      kind: 'spreadsheet',
      fileName: 'May batch.xlsx',
      status: 'queued',
      counts: { total: null, processed: 0, created: 0, duplicate: 0, failed: 0, skipped: 0 },
      error: null,
      createdBy: { id: recruiterId },
    });

    const job = await ctx.prisma.importJob.findUniqueOrThrow({
      where: { id: res.body.id },
      include: { file: true },
    });
    expect(job.file).toMatchObject({
      ownerType: 'import_job',
      ownerId: job.id,
      scanStatus: 'pending',
    });
    expect(job.file.key).toMatch(/^imports\/.+\.xlsx$/);
    const events = await ctx.prisma.outboxEvent.findMany({
      where: { eventType: 'import.requested', aggregateId: job.id },
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toMatchObject({ v: 1, importId: job.id });
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({
      where: { action: 'candidates.import.started', entityId: job.id },
    });
    expect(audit.actorId).toBe(recruiterId);
  });

  it('accepts a zip of resumes and refuses anything else', async () => {
    const zip = await upload(ZIP, 'resumes.zip').expect(201);
    expect(zip.body).toMatchObject({ kind: 'resumes', fileName: 'resumes.zip' });

    const csv = await upload(Buffer.from('name,email\n'), 'list.csv').expect(415);
    expect(csv.body.error.code).toBe('FILE_TYPE_NOT_ALLOWED');
    // A renamed zip is still not a workbook.
    await upload(ZIP, 'sheet.xlsx').expect(415);
    await recruiter.apply(ctx.http().post('/internal/candidate-imports')).expect(400);
  });

  it('lists imports newest first and shows one import with its rows', async () => {
    const list = await recruiter.apply(ctx.http().get('/internal/candidate-imports')).expect(200);
    expect(list.body.items.map((i: { kind: string }) => i.kind)).toEqual([
      'resumes',
      'spreadsheet',
    ]);

    // Rows as the worker writes them.
    const jobId = list.body.items[1].id as string;
    const candidate = await ctx.prisma.candidate.create({
      data: {
        id: '01JD0000000000000000000001',
        orgId: ctx.platformOrgId,
        source: 'import',
        fullName: 'Riya Sharma',
      },
    });
    await ctx.prisma.importRow.createMany({
      data: [
        {
          importJobId: jobId,
          rowNo: 2,
          label: 'Riya Sharma',
          outcome: 'created',
          candidateId: candidate.id,
        },
        {
          importJobId: jobId,
          rowNo: 3,
          label: 'Row 3',
          outcome: 'failed',
          message: 'Needs an email or a phone',
        },
        {
          importJobId: jobId,
          rowNo: 4,
          label: 'Arjun',
          outcome: 'duplicate',
          candidateId: candidate.id,
        },
      ],
    });

    const one = await recruiter
      .apply(ctx.http().get(`/internal/candidate-imports/${jobId}`))
      .expect(200);
    expect(one.body.id).toBe(jobId);

    const rows = await recruiter
      .apply(ctx.http().get(`/internal/candidate-imports/${jobId}/rows?limit=2`))
      .expect(200);
    expect(rows.body).toMatchObject({
      items: [
        { rowNo: 2, outcome: 'created', candidate: { id: candidate.id, fullName: 'Riya Sharma' } },
        { rowNo: 3, outcome: 'failed', message: 'Needs an email or a phone', candidate: null },
      ],
      nextCursor: '3',
    });
    const failed = await recruiter
      .apply(ctx.http().get(`/internal/candidate-imports/${jobId}/rows?outcome=duplicate`))
      .expect(200);
    expect(failed.body.items.map((r: { rowNo: number }) => r.rowNo)).toEqual([4]);

    await recruiter
      .apply(ctx.http().get('/internal/candidate-imports/01JD0000000000000000000099'))
      .expect(404);
  });

  it('serves the Excel template', async () => {
    const res = await recruiter
      .apply(ctx.http().get('/internal/candidate-imports/template'))
      .buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers['content-disposition']).toContain('candidate-import-template.xlsx');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.body as ArrayBuffer);
    const header = book.getWorksheet('Candidates')?.getRow(1).values as unknown[];
    expect(header.slice(1, 4)).toEqual(['Full name *', 'Email', 'Phone']);
    expect(book.getWorksheet('Candidates')?.rowCount).toBe(1);
  });

  it('needs the import permission', async () => {
    await screener.apply(ctx.http().get('/internal/candidate-imports')).expect(403);
    await upload(ZIP, 'resumes.zip', screener).expect(403);
  });
});
