import { Client } from '@elastic/elasticsearch';
import { newId } from '@recruit/contracts';
import { CANDIDATES_INDEX } from '@recruit/server-core';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

const ALIAS = `test_api_${CANDIDATES_INDEX.name}`;
const INDEX = `${ALIAS}_${CANDIDATES_INDEX.version}`;
const LAKH = 10_000_000;

describe('Candidate search (e2e)', () => {
  let ctx: TestContext;
  let es: Client;
  let recruiter: CookieJar;
  let clientAdmin: CookieJar;
  let java: string;
  let python: string;
  let pune: string;
  let maharashtra: string;
  const ids = { riya: newId(), arjun: newId(), neha: newId(), hidden: newId() };

  beforeAll(async () => {
    ctx = await TestContext.create();
    es = new Client({ node: process.env.ELASTICSEARCH_URL });
    recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    const clientId = newId();
    await ctx.prisma.organization.create({ data: { id: clientId, type: 'client', name: 'Acme' } });
    clientAdmin = await ctx.signIn(
      await ctx.createUser({ roleKey: 'client_admin', userType: 'client', orgId: clientId }),
      'client',
    );
    const skill = async (slug: string) =>
      (await ctx.prisma.skill.findFirstOrThrow({ where: { slug } })).id.toString();
    java = await skill('java');
    python = await skill('python');
    const puneRow = await ctx.prisma.location.findFirstOrThrow({
      where: { slug: 'pune-maharashtra' },
      include: { parent: true },
    });
    pune = puneRow.id.toString();
    maharashtra = puneRow.parentId?.toString() ?? '';

    // Rows in the database, and their documents as the worker would index them.
    const people = [
      {
        id: ids.riya,
        fullName: 'Riya Sharma',
        email: 'riya@example.com',
        currentTitle: 'Senior Java Developer',
        totalExpMonths: 72,
        currentCtcPaise: 18 * LAKH,
        noticeDays: 30,
        skills: [java],
        locationIds: [pune],
        states: ['Maharashtra'],
        resumeText: 'Built Spring Boot payment services in Java for a fintech.',
        lastActiveAt: new Date(),
      },
      {
        id: ids.arjun,
        fullName: 'Arjun Mehta',
        email: 'arjun@example.com',
        currentTitle: 'Data Engineer',
        totalExpMonths: 36,
        currentCtcPaise: 12 * LAKH,
        noticeDays: 90,
        skills: [python, java],
        locationIds: [],
        states: [],
        resumeText: 'Python and Spark pipelines; some Java.',
        lastActiveAt: null,
      },
      {
        id: ids.neha,
        fullName: 'Neha Gupta',
        email: 'neha@example.com',
        currentTitle: 'Python Developer',
        totalExpMonths: 24,
        currentCtcPaise: 8 * LAKH,
        noticeDays: 15,
        skills: [python],
        locationIds: [pune],
        states: ['Maharashtra'],
        resumeText: 'Django and FastAPI services.',
        lastActiveAt: null,
      },
    ];
    for (const p of people) {
      await ctx.prisma.candidate.create({
        data: {
          id: p.id,
          orgId: ctx.platformOrgId,
          source: 'manual',
          fullName: p.fullName,
          email: p.email,
          currentTitle: p.currentTitle,
          totalExpMonths: p.totalExpMonths,
          currentCtcPaise: BigInt(p.currentCtcPaise),
          noticeDays: p.noticeDays,
          lastActiveAt: p.lastActiveAt,
          skills: { create: p.skills.map((s, position) => ({ skillId: BigInt(s), position })) },
        },
      });
    }
    // Hidden after it was indexed: the database check keeps it out of results.
    await ctx.prisma.candidate.create({
      data: {
        id: ids.hidden,
        orgId: ctx.platformOrgId,
        source: 'self',
        fullName: 'Hidden Java',
        visibility: 'hidden',
      },
    });

    await es.indices.delete({ index: INDEX, ignore_unavailable: true });
    await es.indices.create({
      index: INDEX,
      mappings: CANDIDATES_INDEX.mappings,
      aliases: { [ALIAS]: {} },
    });
    const now = new Date().toISOString();
    // The hidden profile as it was indexed before it was hidden (Riya's text, little experience).
    const [riyaSeed] = people;
    const docs = riyaSeed
      ? [...people, { ...riyaSeed, id: ids.hidden, fullName: 'Hidden Java', totalExpMonths: 1 }]
      : people;
    for (const p of docs) {
      await es.index({
        index: ALIAS,
        id: p.id,
        document: {
          id: p.id,
          fullName: p.fullName,
          currentTitle: p.currentTitle,
          totalExpMonths: p.totalExpMonths,
          currentCtcPaise: p.currentCtcPaise,
          noticeDays: p.noticeDays,
          skillIds: p.skills,
          locationIds: p.locationIds,
          states: p.states,
          resumeText: p.resumeText,
          visibility: 'recruiters',
          lastActiveAt: p.lastActiveAt?.toISOString() ?? null,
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

  const search = (body: Record<string, unknown>, jar = recruiter) =>
    jar.apply(ctx.http().post('/internal/candidates/search')).send(body);
  const names = (res: { body: { items: { fullName: string }[] } }) =>
    res.body.items.map((i) => i.fullName).sort();

  it('finds by boolean keywords and highlights the match', async () => {
    const res = await search({ keywords: 'java NOT spark' }).expect(200);
    expect(names(res)).toEqual(['Riya Sharma']);
    expect(res.body).toMatchObject({ total: 2, totalIsLowerBound: false, page: 1, pageSize: 20 });
    const riya = res.body.items[0];
    expect(riya.highlights.join(' ')).toContain('<mark>Java</mark>');
    // Rows come from the database: masked list fields only, never the email.
    expect(riya).toMatchObject({ currentCtcPaise: 18 * LAKH, skills: ['Java'] });
    expect(JSON.stringify(res.body)).not.toContain('riya@example.com');

    const either = await search({ keywords: '"data engineer" OR django' }).expect(200);
    expect(names(either)).toEqual(['Arjun Mehta', 'Neha Gupta']);
  });

  it('filters by skills, experience, CTC, notice, location and activity', async () => {
    expect(names(await search({ skillIds: [java, python] }).expect(200))).toEqual(['Arjun Mehta']);
    expect(
      names(await search({ skillIds: [java, python], skillMatch: 'any' }).expect(200)),
    ).toEqual(['Arjun Mehta', 'Neha Gupta', 'Riya Sharma']);
    expect(names(await search({ minExpYears: 3, maxExpYears: 5 }).expect(200))).toEqual([
      'Arjun Mehta',
    ]);
    expect(names(await search({ maxCurrentCtcLakhs: 12 }).expect(200))).toEqual([
      'Arjun Mehta',
      'Neha Gupta',
    ]);
    expect(names(await search({ maxNoticeDays: 30 }).expect(200))).toEqual([
      'Neha Gupta',
      'Riya Sharma',
    ]);
    expect(names(await search({ locationIds: [maharashtra] }).expect(200))).toEqual([
      'Neha Gupta',
      'Riya Sharma',
    ]);
    expect(names(await search({ locationIds: [pune], activeWithinDays: 7 }).expect(200))).toEqual([
      'Riya Sharma',
    ]);
  });

  it('sorts by experience and pages', async () => {
    const first = await search({ sort: 'experience', pageSize: 2 }).expect(200);
    expect(first.body.items.map((i: { fullName: string }) => i.fullName)).toEqual([
      'Riya Sharma',
      'Arjun Mehta',
    ]);
    const second = await search({ sort: 'experience', pageSize: 2, page: 2 }).expect(200);
    expect(second.body.items.map((i: { fullName: string }) => i.fullName)).toEqual(['Neha Gupta']);
  });

  it('validates the request and is for our team only', async () => {
    const bad = await search({ minExpYears: 8, maxExpYears: 2 }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_FAILED');
    await search({}, clientAdmin).expect(403);
  });
});
