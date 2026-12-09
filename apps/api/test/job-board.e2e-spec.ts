import { Client } from '@elastic/elasticsearch';
import { newId } from '@recruit/contracts';
import { JOBS_INDEX } from '@recruit/server-core';
import { TestContext } from './support/test-context';

const ALIAS = `test_api_${JOBS_INDEX.name}`;
const INDEX = `${ALIAS}_${JOBS_INDEX.version}`;
const LAKH = 10_000_000;
const DAY = 24 * 60 * 60 * 1000;
const DESCRIPTION =
  '<p>Build payment services in Java and Spring Boot for a fast-growing fintech team. You will own APIs end to end.</p>';

describe('Public job board (e2e)', () => {
  let ctx: TestContext;
  let es: Client;
  const slugs = {
    java: `java-developer-${Date.now().toString(36)}`,
    data: `data-engineer-${Date.now().toString(36)}`,
    internal: `internal-role-${Date.now().toString(36)}`,
    closed: `closed-role-${Date.now().toString(36)}`,
    paused: `paused-role-${Date.now().toString(36)}`,
  };

  beforeAll(async () => {
    ctx = await TestContext.create();
    es = new Client({ node: process.env.ELASTICSEARCH_URL });
    const acme = newId();
    const secret = newId();
    await ctx.prisma.organization.createMany({
      data: [
        { id: acme, type: 'client', name: 'Acme Payments' },
        { id: secret, type: 'client', name: 'Secret Client Pvt' },
      ],
    });
    const java = await ctx.prisma.skill.findFirstOrThrow({ where: { slug: 'java' } });
    const python = await ctx.prisma.skill.findFirstOrThrow({ where: { slug: 'python' } });
    const pune = await ctx.prisma.location.findFirstOrThrow({
      where: { name: 'Pune', kind: 'city' },
    });
    const bengaluru = await ctx.prisma.location.findFirstOrThrow({
      where: { name: 'Bengaluru', kind: 'city' },
    });

    const now = Date.now();
    const jobs = [
      {
        slug: slugs.java,
        title: 'Senior Java Developer',
        client: acme,
        visibility: 'public',
        status: 'live',
        workMode: 'remote',
        exp: [36, 96],
        ctc: [12, 20],
        skill: java,
        place: pune,
        state: 'Maharashtra',
        published: now - 2 * DAY,
        closesAt: null,
        text: 'Build payment services in Java and Spring Boot for a fintech team.',
      },
      {
        slug: slugs.data,
        title: 'Data Engineer',
        client: secret,
        visibility: 'confidential',
        status: 'live',
        workMode: 'onsite',
        exp: [12, 48],
        ctc: [8, 14],
        skill: python,
        place: bengaluru,
        state: 'Karnataka',
        published: now - 10 * DAY,
        closesAt: new Date(now + 5 * DAY),
        text: 'Build Spark pipelines in Python for an analytics team.',
      },
      {
        slug: slugs.internal,
        title: 'Internal Java Role',
        client: acme,
        visibility: 'internal',
        status: 'live',
        workMode: 'remote',
        exp: [0, 120],
        ctc: [1, 99],
        skill: java,
        place: pune,
        state: 'Maharashtra',
        published: now - DAY,
        closesAt: null,
      },
      {
        slug: slugs.closed,
        title: 'Expired Java Role',
        client: acme,
        visibility: 'public',
        status: 'live',
        workMode: 'remote',
        exp: [0, 120],
        ctc: [1, 99],
        skill: java,
        place: pune,
        state: 'Maharashtra',
        published: now - 20 * DAY,
        closesAt: new Date(now - DAY),
      },
      {
        // Put on hold after it was indexed: the index still says live, the database does not.
        slug: slugs.paused,
        title: 'Paused Java Role',
        client: acme,
        visibility: 'public',
        status: 'on_hold',
        workMode: 'remote',
        exp: [0, 120],
        ctc: [1, 99],
        skill: java,
        place: pune,
        state: 'Maharashtra',
        published: now - DAY,
        closesAt: null,
      },
    ];

    await es.indices.delete({ index: INDEX, ignore_unavailable: true });
    await es.indices.create({
      index: INDEX,
      mappings: JOBS_INDEX.mappings,
      aliases: { [ALIAS]: {} },
    });
    for (const j of jobs) {
      const id = newId();
      await ctx.prisma.job.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          clientOrgId: j.client,
          source: 'internal',
          title: j.title,
          description: DESCRIPTION,
          minExpMonths: j.exp[0] ?? 0,
          maxExpMonths: j.exp[1] ?? 0,
          minCtcPaise: BigInt((j.ctc[0] ?? 0) * LAKH),
          maxCtcPaise: BigInt((j.ctc[1] ?? 0) * LAKH),
          workMode: j.workMode,
          employmentType: 'full_time',
          status: j.status,
          visibility: j.visibility,
          slug: j.slug,
          publishedAt: new Date(j.published),
          closesAt: j.closesAt,
          skills: { create: [{ skillId: j.skill.id, isMustHave: true, position: 0 }] },
          locations: { create: [{ locationId: j.place.id, position: 0 }] },
          questions: {
            create: [
              {
                position: 0,
                prompt: 'Are you willing to relocate?',
                type: 'yes_no',
                isKnockout: true,
                expectedAnswer: 'yes',
              },
            ],
          },
        },
      });
      await es.index({
        index: ALIAS,
        id,
        document: {
          id,
          slug: j.slug,
          title: j.title,
          description: j.text ?? 'Java services for a payments team.',
          status: 'live',
          visibility: j.visibility,
          workMode: j.workMode,
          employmentType: 'full_time',
          minExpMonths: j.exp[0],
          maxExpMonths: j.exp[1],
          minCtcPaise: (j.ctc[0] ?? 0) * LAKH,
          maxCtcPaise: (j.ctc[1] ?? 0) * LAKH,
          client: { id: j.client, name: 'kept in the index only' },
          skills: [j.skill.name],
          skillIds: [j.skill.id.toString()],
          locations: [j.place.name],
          locationIds: [j.place.id.toString()],
          states: [j.state],
          publishedAt: new Date(j.published).toISOString(),
          closesAt: j.closesAt?.toISOString() ?? null,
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

  const board = (query: Record<string, string> = {}) =>
    ctx.http().get('/public/jobs').query(query).expect(200);
  const titles = (res: { body: { items: { title: string }[] } }) =>
    res.body.items.map((i) => i.title);

  it('lists live, open, non-internal jobs to anyone, newest first', async () => {
    const res = await board();
    expect(titles(res)).toEqual(['Senior Java Developer', 'Data Engineer']);
    expect(res.headers['cache-control']).toBe('public, max-age=60');
    const [java, data] = res.body.items;
    expect(java).toMatchObject({
      slug: slugs.java,
      company: 'Acme Payments',
      workMode: 'remote',
      minCtcPaise: 12 * LAKH,
      locations: ['Pune'],
      skills: ['Java'],
    });
    expect(java.snippet).toMatch(/^Build payment services in Java/);
    // A confidential job never names its client, not even in passing.
    expect(data.company).toBeNull();
    expect(JSON.stringify(res.body)).not.toMatch(/Secret Client|kept in the index/);
  });

  it('filters by keywords, place, experience, salary, mode and date', async () => {
    expect(titles(await board({ q: 'java spring' }))).toEqual(['Senior Java Developer']);
    expect(titles(await board({ location: 'karnataka' }))).toEqual(['Data Engineer']);
    expect(titles(await board({ location: 'Pune' }))).toEqual(['Senior Java Developer']);
    expect(titles(await board({ exp: '2' }))).toEqual(['Data Engineer']);
    expect(titles(await board({ minSalary: '15' }))).toEqual(['Senior Java Developer']);
    expect(titles(await board({ workMode: 'onsite,hybrid' }))).toEqual(['Data Engineer']);
    expect(titles(await board({ posted: '7' }))).toEqual(['Senior Java Developer']);
    // A hand-edited URL never errors.
    expect(titles(await board({ exp: 'lots', page: '-1' }))).toHaveLength(2);
  });

  it('shows a job by its slug without internal fields or knockout rules', async () => {
    const res = await ctx.http().get(`/public/jobs/${slugs.java}`).expect(200);
    expect(res.body).toMatchObject({
      title: 'Senior Java Developer',
      company: 'Acme Payments',
      description: DESCRIPTION,
      places: [{ city: 'Pune', state: 'Maharashtra' }],
      questions: [
        { prompt: 'Are you willing to relocate?', type: 'yes_no', options: [], isRequired: true },
      ],
    });
    expect(res.body.questions[0]).not.toHaveProperty('expectedAnswer');
    expect(res.body.questions[0]).not.toHaveProperty('isKnockout');
    for (const key of ['status', 'priority', 'slaHours', 'clientOrgId', 'assignees']) {
      expect(res.body).not.toHaveProperty(key);
    }

    for (const hidden of [slugs.internal, slugs.closed, slugs.paused, 'no-such-job']) {
      await ctx.http().get(`/public/jobs/${hidden}`).expect(404);
    }
    await ctx.http().get('/public/jobs/NOT A SLUG').expect(400);
  });

  it('lists every job on the board for the sitemap', async () => {
    const res = await ctx.http().get('/public/jobs/sitemap').expect(200);
    const listed = (res.body as { slug: string }[]).map((e) => e.slug);
    expect(listed).toEqual(expect.arrayContaining([slugs.java, slugs.data]));
    expect(listed).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/internal|closed|paused/)]),
    );
  });
});
