import { newId, type StoredResumeParse } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

/** Enough of a PDF for the upload check, which reads the file's first bytes. */
const PDF = Buffer.from('%PDF-1.4\n% resume\n1 0 obj\n<< >>\nendobj\ntrailer\n<< >>\n%%EOF\n');

describe('Candidates (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let recruiterId: string;
  let admin: CookieJar;
  let clientAdmin: CookieJar;
  let java: string;
  let spring: string;
  let pune: string;
  let btech: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const user = await ctx.createUser({ roleKey: 'recruiter' });
    recruiterId = user.id;
    recruiter = await ctx.signIn(user);
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    const clientId = newId();
    await ctx.prisma.organization.create({ data: { id: clientId, type: 'client', name: 'Acme' } });
    clientAdmin = await ctx.signIn(
      await ctx.createUser({ roleKey: 'client_admin', userType: 'client', orgId: clientId }),
      'client',
    );
    const id = async (model: 'skill' | 'location' | 'qualification', where: object) =>
      (
        await (ctx.prisma[model] as typeof ctx.prisma.skill).findFirstOrThrow({ where })
      ).id.toString();
    java = await id('skill', { slug: 'java' });
    spring = await id('skill', { slug: 'spring-boot' });
    pune = await id('location', { slug: 'pune-maharashtra' });
    btech = await id('qualification', {});
  });

  afterAll(async () => {
    await ctx.close();
  });

  const createCandidate = (body: Record<string, unknown>, jar = recruiter) =>
    jar.apply(ctx.http().post('/internal/candidates')).send(body);

  const outbox = (eventType: string, aggregateId: string) =>
    ctx.prisma.outboxEvent.findMany({ where: { eventType, aggregateId } });

  describe('candidate portal', () => {
    it('creates the profile on first visit from the verified email', async () => {
      const { jar, userId } = await ctx.signInCandidate('neha.verma@example.com');
      const first = await jar.apply(ctx.http().get('/candidate/profile')).expect(200);
      expect(first.body).toMatchObject({
        email: 'neha.verma@example.com',
        phone: null,
        visibility: 'recruiters',
        documents: [],
        version: 1,
      });
      const again = await jar.apply(ctx.http().get('/candidate/profile')).expect(200);
      expect(again.body.id).toBe(first.body.id);
      const row = await ctx.prisma.candidate.findUniqueOrThrow({ where: { id: first.body.id } });
      expect(row).toMatchObject({ userId, source: 'self', orgId: ctx.platformOrgId });
      expect(await outbox('candidate.created', first.body.id)).toHaveLength(1);
    });

    it('saves the profile, scores it and refuses stale or invalid edits', async () => {
      const { jar } = await ctx.signInCandidate('karan.mehta@example.com');
      const profile = (await jar.apply(ctx.http().get('/candidate/profile')).expect(200)).body;
      const update = {
        version: profile.version,
        fullName: 'Karan Mehta',
        headline: 'Java backend engineer',
        totalExpMonths: 60,
        currentCtcPaise: 18_00_000_00,
        expectedCtcPaise: 24_00_000_00,
        noticeDays: 30,
        currentLocationId: pune,
        preferredLocationIds: [pune],
        workModes: ['hybrid', 'remote'],
        skills: [
          { skillId: java, years: 5 },
          { skillId: spring, years: 3 },
        ],
        experiences: [
          { title: 'Senior Engineer', company: 'Paytm', startMonth: '2022-04', isCurrent: true },
          { title: 'Engineer', company: 'Infosys', startMonth: '2019-07', endMonth: '2022-03' },
        ],
        educations: [{ qualificationId: btech, degree: 'B.Tech', endYear: 2019 }],
        visibility: 'public',
      };
      const saved = await jar
        .apply(ctx.http().patch('/candidate/profile'))
        .send(update)
        .expect(200);
      expect(saved.body).toMatchObject({
        fullName: 'Karan Mehta',
        version: profile.version + 1,
        visibility: 'public',
        currentLocation: { id: pune, name: 'Pune', hint: 'Maharashtra' },
        workModes: ['hybrid', 'remote'],
        skills: [
          { id: java, name: 'Java', years: 5 },
          { id: spring, name: 'Spring Boot', years: 3 },
        ],
        experiences: [
          { title: 'Senior Engineer', startMonth: '2022-04', endMonth: null, isCurrent: true },
          { title: 'Engineer', startMonth: '2019-07', endMonth: '2022-03' },
        ],
        educations: [{ degree: 'B.Tech', qualification: { id: btech }, endYear: 2019 }],
      });
      // Everything but a resume (5) and a third skill (15).
      expect(saved.body.profileScore).toBe(80);

      const stale = await jar
        .apply(ctx.http().patch('/candidate/profile'))
        .send(update)
        .expect(409);
      expect(stale.body.error.code).toBe('CONFLICT');

      const badSkill = await jar
        .apply(ctx.http().patch('/candidate/profile'))
        .send({ version: saved.body.version, skills: [{ skillId: '999999' }] })
        .expect(422);
      expect(badSkill.body.error.details.field).toBe('skills');

      const audit = await ctx.prisma.auditLog.findFirstOrThrow({
        where: { action: 'candidates.profile.updated', entityId: profile.id },
      });
      // PII is reduced to "set or not" in the audit trail.
      expect(JSON.stringify(audit.after)).not.toContain('karan.mehta@example.com');
    });

    it('links the profile our team already holds when the candidate signs up', async () => {
      const created = await createCandidate({
        fullName: 'Pooja Iyer',
        email: 'pooja.iyer@example.com',
        currentTitle: 'QA Lead',
      }).expect(201);
      const { jar, userId } = await ctx.signInCandidate('Pooja.Iyer@example.com');
      const mine = await jar.apply(ctx.http().get('/candidate/profile')).expect(200);
      expect(mine.body).toMatchObject({ id: created.body.id, currentTitle: 'QA Lead' });
      const row = await ctx.prisma.candidate.findUniqueOrThrow({ where: { id: created.body.id } });
      expect(row).toMatchObject({ userId, source: 'manual' });
      expect(
        await ctx.prisma.auditLog.count({
          where: { action: 'candidates.candidate.claimed', entityId: created.body.id },
        }),
      ).toBe(1);
    });

    it('uploads a resume for the worker and offers the parsed details to confirm', async () => {
      const { jar } = await ctx.signInCandidate('ishaan.rao@example.com');
      const uploaded = await jar
        .apply(ctx.http().post('/candidate/resumes'))
        .attach('file', PDF, { filename: 'Ishaan CV.pdf', contentType: 'application/pdf' })
        .expect(201);
      expect(uploaded.body).toMatchObject({
        fileName: 'Ishaan CV.pdf',
        mime: 'application/pdf',
        isPrimary: true,
        parseStatus: 'queued',
        downloadable: false,
      });
      const doc = await ctx.prisma.candidateDocument.findUniqueOrThrow({
        where: { id: uploaded.body.id },
        include: { file: true },
      });
      expect(doc).toMatchObject({ applyMode: 'suggest', file: { scanStatus: 'pending' } });
      const events = await outbox('resume.uploaded', uploaded.body.id);
      expect(events[0]?.payload).toMatchObject({ v: 1, documentId: doc.id });

      // Not parsed yet.
      await jar.apply(ctx.http().get(`/candidate/resumes/${doc.id}/suggestion`)).expect(409);
      const notScanned = await jar
        .apply(ctx.http().get(`/candidate/resumes/${doc.id}/download`))
        .expect(409);
      expect(notScanned.body.error.code).toBe('FILE_NOT_AVAILABLE');

      // What the worker writes after a parse.
      const parse: StoredResumeParse = {
        v: 1,
        resume: {
          fullName: 'Ishaan Rao',
          email: 'ishaan.rao@example.com',
          phone: '+919812345678',
          dateOfBirth: null,
          headline: 'Data engineer',
          currentTitle: 'Data Engineer',
          currentCompany: 'Swiggy',
          totalExperienceMonths: 48,
          currentCtcLakhs: 20,
          expectedCtcLakhs: null,
          noticePeriodDays: 60,
          currentCity: 'Pune',
          summary: null,
          skills: [
            { name: 'Java', years: 4 },
            { name: 'Snowflake', years: null },
          ],
          experiences: [
            {
              title: 'Data Engineer',
              company: 'Swiggy',
              startMonth: '2021-01',
              endMonth: null,
              isCurrent: true,
              description: null,
            },
          ],
          educations: [],
        },
        skillMatches: [
          { name: 'Java', skillId: java },
          { name: 'Snowflake', skillId: null },
        ],
        currentLocationId: pune,
      };
      await ctx.prisma.candidateDocument.update({
        where: { id: doc.id },
        data: { parseStatus: 'parsed', parsedAt: new Date(), parsedData: { ...parse } },
      });
      await ctx.prisma.storedFile.update({
        where: { id: doc.fileId },
        data: { scanStatus: 'clean' },
      });

      const suggestion = await jar
        .apply(ctx.http().get(`/candidate/resumes/${doc.id}/suggestion`))
        .expect(200);
      expect(suggestion.body).toMatchObject({
        fullName: 'Ishaan Rao',
        currentCtcPaise: 20_00_000_00,
        currentLocation: { id: pune, name: 'Pune' },
        skills: [{ id: java, name: 'Java', years: 4 }],
        unmatchedSkills: ['Snowflake'],
      });
      // Suggesting changes nothing on the profile until the candidate saves it.
      const profile = await jar.apply(ctx.http().get('/candidate/profile')).expect(200);
      expect(profile.body.fullName).toBeNull();

      const reviewed = await jar
        .apply(ctx.http().post(`/candidate/resumes/${doc.id}/review`))
        .send({ decision: 'applied' })
        .expect(200);
      expect(reviewed.body.reviewedAt).not.toBeNull();

      const link = await jar
        .apply(ctx.http().get(`/candidate/resumes/${doc.id}/download`))
        .expect(200);
      const download = await fetch(link.body.url as string);
      expect(download.status).toBe(200);
      expect(download.headers.get('content-disposition')).toContain('Ishaan%20CV.pdf');
      expect(Buffer.from(await download.arrayBuffer()).equals(PDF)).toBe(true);
    });

    it('keeps candidates out of the workspace and staff out of the portal', async () => {
      const { jar } = await ctx.signInCandidate('outsider@example.com');
      await jar.apply(ctx.http().get('/internal/candidates')).expect(403);
      await recruiter.apply(ctx.http().get('/candidate/profile')).expect(403);
      await clientAdmin.apply(ctx.http().get('/internal/candidates')).expect(403);
    });
  });

  describe('workspace', () => {
    it('adds a candidate with masked contact details', async () => {
      const res = await createCandidate({
        fullName: 'Aditya Kulkarni',
        email: 'Aditya.K@Example.com',
        phone: '98765 43210',
        dob: '1993-06-15',
        currentTitle: 'Engineering Manager',
        skills: [{ skillId: java }],
      }).expect(201);
      expect(res.body).toMatchObject({
        fullName: 'Aditya Kulkarni',
        source: 'manual',
        contact: { email: 'a•••@example.com', phone: '+91 98•••••210', canReveal: true },
        possibleDuplicate: null,
        createdBy: { id: recruiterId },
        can: { edit: true },
      });
      expect(res.body).not.toHaveProperty('email');
      expect(await outbox('candidate.created', res.body.id)).toHaveLength(1);
      const row = await ctx.prisma.candidate.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(row).toMatchObject({ email: 'aditya.k@example.com', phone: '+919876543210' });
      expect(row.dedupeKey).toMatch(/^[0-9a-f]{64}$/);
    });

    it('applies the dedupe rules', async () => {
      const first = await createCandidate({
        fullName: 'Sneha Patil',
        email: 'sneha.patil@example.com',
        dob: '1995-03-02',
      }).expect(201);

      // Rule 1: the same email or phone is the same person.
      const sameEmail = await createCandidate({
        fullName: 'S. Patil',
        email: 'SNEHA.PATIL@example.com',
      }).expect(409);
      expect(sameEmail.body.error).toMatchObject({
        code: 'CANDIDATE_DUPLICATE',
        details: { field: 'email', candidateId: first.body.id },
      });

      // Rule 2: the same name and date of birth is flagged for a person to check.
      const twin = await createCandidate({
        fullName: 'Patil Sneha',
        phone: '9123456780',
        dob: '1995-03-02',
      }).expect(201);
      expect(twin.body.possibleDuplicate).toEqual({ id: first.body.id, fullName: 'Sneha Patil' });
    });

    it('reveals contact details only on request, and logs every reveal', async () => {
      const created = await createCandidate({
        fullName: 'Rahul Nair',
        email: 'rahul.nair@example.com',
      }).expect(201);
      const revealed = await recruiter
        .apply(ctx.http().post(`/internal/candidates/${created.body.id}/reveal-contact`))
        .expect(200);
      expect(revealed.body).toEqual({ email: 'rahul.nair@example.com', phone: null });
      const logs = await ctx.prisma.auditLog.findMany({
        where: { action: 'candidates.contact.revealed', entityId: created.body.id },
      });
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ actorId: recruiterId });
      await clientAdmin
        .apply(ctx.http().post(`/internal/candidates/${created.body.id}/reveal-contact`))
        .expect(403);
    });

    it('edits a profile and protects contact details', async () => {
      const a = await createCandidate({
        fullName: 'Meera Joshi',
        email: 'meera@example.com',
      }).expect(201);
      const b = await createCandidate({
        fullName: 'Vikram Rao',
        email: 'vikram@example.com',
      }).expect(201);

      const taken = await recruiter
        .apply(ctx.http().patch(`/internal/candidates/${b.body.id}`))
        .send({ version: b.body.version, email: 'meera@example.com' })
        .expect(409);
      expect(taken.body.error.details.candidateId).toBe(a.body.id);

      const noContact = await recruiter
        .apply(ctx.http().patch(`/internal/candidates/${b.body.id}`))
        .send({ version: b.body.version, email: null })
        .expect(422);
      expect(noContact.body.error.code).toBe('CANDIDATE_CONTACT_REQUIRED');

      const edited = await recruiter
        .apply(ctx.http().patch(`/internal/candidates/${b.body.id}`))
        .send({
          version: b.body.version,
          phone: '+91 99887 76655',
          noticeDays: 15,
          experiences: [
            { title: 'Lead', company: 'Zomato', startMonth: '2020-01', isCurrent: true },
          ],
        })
        .expect(200);
      expect(edited.body).toMatchObject({
        version: b.body.version + 1,
        noticeDays: 15,
        contact: { phone: '+91 99•••••655' },
        experiences: [{ title: 'Lead', company: 'Zomato' }],
      });
      const audit = await ctx.prisma.auditLog.findFirstOrThrow({
        where: { action: 'candidates.candidate.updated', entityId: b.body.id },
      });
      expect(audit.after).toMatchObject({ contactChanged: true, hasPhone: true });
    });

    it('uploads resumes, checks the file type and audits downloads', async () => {
      const created = await createCandidate({ fullName: 'Farhan Ali', phone: '9000000001' }).expect(
        201,
      );
      const url = `/internal/candidates/${created.body.id}/resumes`;

      const exe = await recruiter
        .apply(ctx.http().post(url))
        .attach('file', Buffer.from('MZ\x90\x00 not a resume'), {
          filename: 'resume.pdf',
          contentType: 'application/pdf',
        })
        .expect(415);
      expect(exe.body.error.code).toBe('FILE_TYPE_NOT_ALLOWED');

      const tooBig = Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]);
      await recruiter
        .apply(ctx.http().post(url))
        .attach('file', tooBig, { filename: 'big.pdf', contentType: 'application/pdf' })
        .expect(413);

      const missing = await recruiter.apply(ctx.http().post(url)).expect(400);
      expect(missing.body.error.code).toBe('FILE_REQUIRED');

      const first = await recruiter
        .apply(ctx.http().post(url))
        .attach('file', PDF, { filename: 'farhan-2025.pdf', contentType: 'application/pdf' })
        .expect(201);
      const second = await recruiter
        .apply(ctx.http().post(url))
        .attach('file', PDF, { filename: 'farhan-2026.pdf', contentType: 'application/pdf' })
        .expect(201);
      const detail = await recruiter
        .apply(ctx.http().get(`/internal/candidates/${created.body.id}`))
        .expect(200);
      expect(detail.body.documents).toMatchObject([
        { id: second.body.id, isPrimary: true },
        { id: first.body.id, isPrimary: false },
      ]);
      expect(
        await ctx.prisma.candidateDocument.findUniqueOrThrow({ where: { id: second.body.id } }),
      ).toMatchObject({ applyMode: 'fill', uploadedBy: recruiterId });
      // A resume counts towards the profile score.
      expect(detail.body.profileScore).toBeGreaterThan(created.body.profileScore);

      const doc = await ctx.prisma.candidateDocument.findUniqueOrThrow({
        where: { id: second.body.id },
      });
      await ctx.prisma.storedFile.update({
        where: { id: doc.fileId },
        data: { scanStatus: 'clean' },
      });
      const link = await recruiter
        .apply(ctx.http().get(`/internal/candidates/${created.body.id}/resumes/${doc.id}/download`))
        .expect(200);
      expect(link.body.url).toContain('X-Amz-Signature');
      expect(
        await ctx.prisma.auditLog.count({
          where: { action: 'candidates.resume.downloaded', entityId: created.body.id },
        }),
      ).toBe(1);

      // Another candidate's document id is not found through this candidate.
      const other = await createCandidate({ fullName: 'Other Person', phone: '9000000002' }).expect(
        201,
      );
      await recruiter
        .apply(ctx.http().get(`/internal/candidates/${other.body.id}/resumes/${doc.id}/download`))
        .expect(404);
    });

    it('lists candidates newest first with a name filter', async () => {
      await createCandidate({ fullName: 'Listing Alpha', phone: '9000000011' }).expect(201);
      await createCandidate({ fullName: 'Listing Beta', phone: '9000000012' }).expect(201);
      const page = await admin
        .apply(ctx.http().get('/internal/candidates').query({ q: 'Listing', limit: 1 }))
        .expect(200);
      expect(page.body.items).toMatchObject([{ fullName: 'Listing Beta' }]);
      expect(page.body.nextCursor).toEqual(expect.any(String));
      const next = await admin
        .apply(
          ctx
            .http()
            .get('/internal/candidates')
            .query({ q: 'Listing', cursor: page.body.nextCursor }),
        )
        .expect(200);
      expect(next.body.items).toMatchObject([{ fullName: 'Listing Alpha' }]);
    });

    it('answers 404 for unknown candidates', async () => {
      await recruiter.apply(ctx.http().get(`/internal/candidates/${newId()}`)).expect(404);
    });
  });
});
