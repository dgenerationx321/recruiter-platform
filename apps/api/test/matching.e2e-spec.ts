import { Client } from '@elastic/elasticsearch';
import { newId } from '@recruit/contracts';
import { CANDIDATES_INDEX } from '@recruit/server-core';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

const ALIAS = `test_api_${CANDIDATES_INDEX.name}`;
const INDEX = `${ALIAS}_${CANDIDATES_INDEX.version}`;

describe('Candidate matching (e2e)', () => {
  let ctx: TestContext;
  let es: Client;
  let recruiter: CookieJar;
  let outsider: CookieJar;
  let client: CookieJar;
  let jobId: string;
  const ids = { riya: newId(), arjun: newId(), meera: newId() };

  beforeAll(async () => {
    ctx = await TestContext.create();
    es = new Client({ node: process.env.ELASTICSEARCH_URL });
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    outsider = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme' },
    });
    client = await ctx.signIn(
      await ctx.createUser({ roleKey: 'client_admin', userType: 'client', orgId: clientOrgId }),
      'client',
    );
    const skill = async (slug: string) =>
      (await ctx.prisma.skill.findFirstOrThrow({ where: { slug } })).id;
    const java = await skill('java');
    const python = await skill('python');
    const pune = (
      await ctx.prisma.location.findFirstOrThrow({ where: { slug: 'pune-maharashtra' } })
    ).id;

    jobId = newId();
    await ctx.prisma.job.create({
      data: {
        id: jobId,
        orgId: ctx.platformOrgId,
        clientOrgId,
        source: 'internal',
        title: 'Java Developer',
        description: '<p>Build payment services in Java and Spring Boot.</p>',
        minExpMonths: 48,
        maxExpMonths: 96,
        workMode: 'hybrid',
        employmentType: 'full_time',
        status: 'live',
        slug: `java-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
        assignments: { create: [{ userId: recruiterUser.id, role: 'recruiter' }] },
        skills: {
          create: [
            { skillId: java, isMustHave: true, position: 0 },
            { skillId: python, isMustHave: false, position: 1 },
          ],
        },
        locations: { create: [{ locationId: pune, position: 0 }] },
      },
    });

    const people = [
      {
        id: ids.riya,
        fullName: 'Riya Sharma',
        currentTitle: 'Senior Java Developer',
        totalExpMonths: 72,
        noticeDays: 15,
        skills: [java, python],
        location: pune,
        resumeText: 'Built Spring Boot payment services in Java for a fintech.',
      },
      {
        id: ids.arjun,
        fullName: 'Arjun Mehta',
        currentTitle: 'Python Developer',
        totalExpMonths: 30,
        noticeDays: 60,
        skills: [python],
        location: null,
        resumeText: 'Django services.',
      },
      {
        id: ids.meera,
        fullName: 'Meera Iyer',
        currentTitle: 'Java Developer',
        totalExpMonths: 60,
        noticeDays: 30,
        skills: [java],
        location: pune,
        resumeText: 'Java and Spring.',
      },
    ];
    for (const p of people) {
      await ctx.prisma.candidate.create({
        data: {
          id: p.id,
          orgId: ctx.platformOrgId,
          source: 'manual',
          fullName: p.fullName,
          currentTitle: p.currentTitle,
          totalExpMonths: p.totalExpMonths,
          noticeDays: p.noticeDays,
          ...(p.location ? { currentLocationId: p.location } : {}),
          skills: { create: p.skills.map((s, position) => ({ skillId: s, position })) },
        },
      });
    }
    // Meera is already on the job.
    await ctx.prisma.application.create({
      data: {
        id: newId(),
        orgId: ctx.platformOrgId,
        jobId,
        candidateId: ids.meera,
        clientOrgId,
        source: 'sourced',
      },
    });

    await es.indices.delete({ index: INDEX, ignore_unavailable: true });
    await es.indices.create({
      index: INDEX,
      mappings: CANDIDATES_INDEX.mappings,
      aliases: { [ALIAS]: {} },
    });
    const now = new Date().toISOString();
    for (const p of people) {
      await es.index({
        index: ALIAS,
        id: p.id,
        document: {
          id: p.id,
          fullName: p.fullName,
          currentTitle: p.currentTitle,
          totalExpMonths: p.totalExpMonths,
          noticeDays: p.noticeDays,
          skillIds: p.skills.map(String),
          locationIds: p.location ? [String(p.location)] : [],
          resumeText: p.resumeText,
          visibility: 'recruiters',
          createdAt: now,
          updatedAt: now,
        },
      });
    }
    await es.indices.refresh({ index: INDEX });
  });

  afterAll(async () => {
    await es.indices.delete({ index: INDEX, ignore_unavailable: true });
    await es.close();
    await ctx.close();
  });

  const get = (jar: CookieJar, url: string) => jar.apply(ctx.http().get(url));

  it('ranks database candidates for the job, with reasons, leaving out those already on it', async () => {
    const res = await get(recruiter, `/internal/jobs/${jobId}/matches`).expect(200);
    expect(res.body.map((m: { candidate: { id: string } }) => m.candidate.id)).toEqual([
      ids.riya,
      ids.arjun,
    ]);
    const [riya, arjun] = res.body;
    expect(riya.score).toBeGreaterThan(arjun.score);
    expect(riya.score).toBeGreaterThanOrEqual(80);
    expect(riya.reasons).toEqual(
      expect.arrayContaining([
        '1 of 1 must-have skills: Java',
        'Also knows Python',
        '6 yrs experience, in the asked range',
        'Based in Pune',
        '15-day notice',
      ]),
    );
    expect(riya.missing).toEqual([]);
    expect(arjun.missing).toEqual(['Java']);
  });

  it('is for people who can add candidates to the job', async () => {
    await get(outsider, `/internal/jobs/${jobId}/matches`).expect(404);
    await get(client, `/internal/jobs/${jobId}/matches`).expect(403);
  });
});
