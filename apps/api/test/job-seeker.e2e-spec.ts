import { Client } from '@elastic/elasticsearch';
import { newId } from '@recruit/contracts';
import { JOBS_INDEX } from '@recruit/server-core';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

const ALIAS = `test_api_${JOBS_INDEX.name}`;
const INDEX = `${ALIAS}_${JOBS_INDEX.version}`;

describe('Saved jobs, alerts and recommendations (e2e)', () => {
  let ctx: TestContext;
  let es: Client;
  let candidate: CookieJar;
  let recruiter: CookieJar;
  const jobs = { java: newId(), python: newId(), applied: newId(), internal: newId() };

  beforeAll(async () => {
    ctx = await TestContext.create();
    es = new Client({ node: process.env.ELASTICSEARCH_URL });
    recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme Payments' },
    });
    const java = await ctx.prisma.skill.findFirstOrThrow({ where: { slug: 'java' } });
    const python = await ctx.prisma.skill.findFirstOrThrow({ where: { slug: 'python' } });
    const pune = await ctx.prisma.location.findFirstOrThrow({
      where: { name: 'Pune', kind: 'city' },
    });

    const make = async (
      id: string,
      title: string,
      skill: { id: bigint; name: string },
      visibility = 'public',
    ) => {
      await ctx.prisma.job.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          clientOrgId,
          source: 'internal',
          title,
          description: '<p>Services for a payments team.</p>',
          minExpMonths: 24,
          maxExpMonths: 96,
          workMode: 'hybrid',
          employmentType: 'full_time',
          status: 'live',
          visibility,
          slug: `${title.toLowerCase().replace(/\W+/g, '-')}-${id.slice(-6).toLowerCase()}`,
          publishedAt: new Date(),
          skills: { create: [{ skillId: skill.id, isMustHave: true, position: 0 }] },
          locations: { create: [{ locationId: pune.id, position: 0 }] },
        },
      });
      return { id, title, skill, visibility };
    };
    const rows = [
      await make(jobs.java, 'Java Developer', java),
      await make(jobs.python, 'Python Developer', python),
      await make(jobs.applied, 'Java Lead', java),
      await make(jobs.internal, 'Internal Java Role', java, 'internal'),
    ];

    candidate = (await ctx.signInCandidate(`sam.${jobs.java.slice(-6).toLowerCase()}@example.com`))
      .jar;
    const me = (await candidate.apply(ctx.http().get('/candidate/profile')).expect(200)).body
      .id as string;
    await ctx.prisma.candidate.update({
      where: { id: me },
      data: {
        totalExpMonths: 60,
        currentLocationId: pune.id,
        skills: { create: [{ skillId: java.id, position: 0 }] },
      },
    });
    await ctx.prisma.application.create({
      data: {
        id: newId(),
        orgId: ctx.platformOrgId,
        jobId: jobs.applied,
        candidateId: me,
        clientOrgId,
        source: 'applied',
      },
    });

    await es.indices.delete({ index: INDEX, ignore_unavailable: true });
    await es.indices.create({
      index: INDEX,
      mappings: JOBS_INDEX.mappings,
      aliases: { [ALIAS]: {} },
    });
    for (const j of rows) {
      await es.index({
        index: ALIAS,
        id: j.id,
        document: {
          id: j.id,
          title: j.title,
          description: 'Services for a payments team.',
          status: 'live',
          visibility: j.visibility,
          workMode: 'hybrid',
          employmentType: 'full_time',
          minExpMonths: 24,
          maxExpMonths: 96,
          skills: [j.skill.name],
          skillIds: [j.skill.id.toString()],
          locations: ['Pune'],
          locationIds: [pune.id.toString()],
          publishedAt: new Date().toISOString(),
          closesAt: null,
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

  const req = (method: 'get' | 'put' | 'post' | 'delete', url: string, body?: object) => {
    const r = candidate.apply(ctx.http()[method](url));
    return body ? r.send(body) : r;
  };

  it('saves board jobs, once each', async () => {
    await req('put', `/candidate/saved-jobs/${jobs.internal}`).expect(404);
    await req('put', `/candidate/saved-jobs/${jobs.java}`).expect(204);
    await req('put', `/candidate/saved-jobs/${jobs.java}`).expect(204);
    await req('put', `/candidate/saved-jobs/${jobs.python}`).expect(204);
    expect((await req('get', '/candidate/saved-jobs/ids').expect(200)).body.sort()).toEqual(
      [jobs.java, jobs.python].sort(),
    );
    const saved = await req('get', '/candidate/saved-jobs').expect(200);
    expect(saved.body.map((j: { title: string }) => j.title).sort()).toEqual([
      'Java Developer',
      'Python Developer',
    ]);
    await req('delete', `/candidate/saved-jobs/${jobs.python}`).expect(204);
    expect((await req('get', '/candidate/saved-jobs/ids').expect(200)).body).toEqual([jobs.java]);
    await recruiter.apply(ctx.http().get('/candidate/saved-jobs')).expect(403);
  });

  it('keeps up to five job alerts', async () => {
    await req('post', '/candidate/job-alerts', { criteria: {} }).expect(400);
    const created = await req('post', '/candidate/job-alerts', {
      criteria: { q: 'Java', location: 'Pune', workMode: ['hybrid'] },
      frequency: 'daily',
    }).expect(201);
    expect(created.body).toEqual([
      expect.objectContaining({ label: 'Java in Pune, hybrid', frequency: 'daily' }),
    ]);
    for (let i = 0; i < 4; i++) {
      await req('post', '/candidate/job-alerts', { criteria: { q: `Role ${i}` } }).expect(201);
    }
    expect(
      (await req('post', '/candidate/job-alerts', { criteria: { q: 'One more' } }).expect(409)).body
        .error.code,
    ).toBe('LIMIT_REACHED');
    const left = await req(
      'delete',
      `/candidate/job-alerts/${created.body[0].id as string}`,
    ).expect(200);
    expect(left.body).toHaveLength(4);
  });

  it('recommends board jobs that fit the profile, without ones applied to', async () => {
    const res = await req('get', '/candidate/recommended-jobs').expect(200);
    const titles = res.body.map((j: { title: string }) => j.title);
    expect(titles[0]).toBe('Java Developer');
    expect(titles).not.toContain('Java Lead');
    expect(titles).not.toContain('Internal Java Role');
  });
});
