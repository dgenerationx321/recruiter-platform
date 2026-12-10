import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Resume builder (e2e)', () => {
  let ctx: TestContext;
  let candidate: CookieJar;
  let other: CookieJar;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const tag = newId().slice(-6).toLowerCase();
    candidate = (await ctx.signInCandidate(`nisha.${tag}@example.com`)).jar;
    const me = (await candidate.apply(ctx.http().get('/candidate/profile')).expect(200)).body
      .id as string;
    const java = await ctx.prisma.skill.findFirstOrThrow({ where: { slug: 'java' } });
    await ctx.prisma.candidate.update({
      where: { id: me },
      data: {
        fullName: 'Nisha Rao',
        headline: 'Backend engineer',
        summary: 'Six years building payment APIs.',
        skills: { create: [{ skillId: java.id, position: 0 }] },
        experiences: {
          create: {
            title: 'Senior Engineer',
            company: 'Paytm',
            startDate: new Date('2021-04-01T00:00:00.000Z'),
            isCurrent: true,
            description: 'Led the payouts API.\nCut latency by 40%.',
            position: 0,
          },
        },
      },
    });
    other = (await ctx.signInCandidate(`omar.${tag}@example.com`)).jar;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('starts a resume from the profile and saves edits with version checks', async () => {
    const created = await candidate
      .apply(ctx.http().post('/candidate/built-resumes'))
      .send({ name: 'For fintech roles' })
      .expect(201);
    expect(created.body).toMatchObject({
      name: 'For fintech roles',
      templateKey: 'classic',
      version: 1,
      content: {
        fullName: 'Nisha Rao',
        headline: 'Backend engineer',
        summary: 'Six years building payment APIs.',
        skills: ['Java'],
        experience: [
          {
            title: 'Senior Engineer',
            company: 'Paytm',
            start: '2021-04',
            current: true,
            bullets: ['Led the payouts API.', 'Cut latency by 40%.'],
          },
        ],
      },
    });
    const id = created.body.id as string;
    await other.apply(ctx.http().get(`/candidate/built-resumes/${id}`)).expect(404);

    const content = { ...created.body.content, summary: 'Payments engineer.' };
    const saved = await candidate
      .apply(ctx.http().put(`/candidate/built-resumes/${id}`))
      .send({ name: 'Fintech', templateKey: 'modern', content, version: 1 })
      .expect(200);
    expect(saved.body).toMatchObject({ name: 'Fintech', templateKey: 'modern', version: 2 });
    await candidate
      .apply(ctx.http().put(`/candidate/built-resumes/${id}`))
      .send({ name: 'Stale', templateKey: 'modern', content, version: 1 })
      .expect(409);
    await candidate
      .apply(ctx.http().put(`/candidate/built-resumes/${id}`))
      .send({
        name: 'Bad',
        templateKey: 'modern',
        content: { ...content, experience: [{ start: '04/2021' }] },
        version: 2,
      })
      .expect(400);
  });

  it('keeps up to five versions and deletes them', async () => {
    for (let i = 0; i < 4; i++) {
      await candidate
        .apply(ctx.http().post('/candidate/built-resumes'))
        .send({ from: 'blank' })
        .expect(201);
    }
    await candidate.apply(ctx.http().post('/candidate/built-resumes')).send({}).expect(409);
    const list = await candidate.apply(ctx.http().get('/candidate/built-resumes')).expect(200);
    expect(list.body).toHaveLength(5);
    await candidate
      .apply(ctx.http().delete(`/candidate/built-resumes/${list.body[0].id as string}`))
      .expect(204);
    expect(
      (await candidate.apply(ctx.http().get('/candidate/built-resumes')).expect(200)).body,
    ).toHaveLength(4);
  });
});
