import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('CMS (e2e)', () => {
  let ctx: TestContext;
  let admin: CookieJar;
  let recruiter: CookieJar;

  beforeAll(async () => {
    ctx = await TestContext.create();
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('serves built-in home content until an admin edits it', async () => {
    const site = await ctx.http().get('/public/site').expect(200);
    expect(site.body).toMatchObject({
      home: { headline: '', banners: [] },
      banners: [],
      footer: [],
    });
    expect(site.body.home.popularSearches.length).toBeGreaterThan(0);
  });

  it('lets admins set the headline, banners and featured companies', async () => {
    await recruiter.apply(ctx.http().get('/admin/cms/home')).expect(403);
    const home = {
      headline: 'Hiring for 200+ companies across India',
      subline: '',
      popularSearches: ['Nurse', 'Sales'],
      featuredCompanies: [{ name: 'Lumen Health', logoUrl: '', searchTerm: 'Lumen' }],
      banners: [
        {
          id: 'diwali',
          title: 'Festive hiring drive',
          body: 'Retail and logistics roles in 20 cities.',
          ctaLabel: 'See jobs',
          ctaHref: '/jobs?q=retail',
          tone: 'accent',
        },
        { id: 'later', title: 'Next year', startsOn: '2099-01-01' },
      ],
    };
    await admin
      .apply(
        ctx
          .http()
          .put('/admin/cms/home')
          .send({
            ...home,
            banners: [{ id: 'x', title: 'Bad', ctaLabel: 'Go', ctaHref: 'javascript:1' }],
          }),
      )
      .expect(400);
    await admin.apply(ctx.http().put('/admin/cms/home').send(home)).expect(200);
    const site = await ctx.http().get('/public/site').expect(200);
    expect(site.body.home.headline).toBe(home.headline);
    expect(site.body.banners.map((b: { id: string }) => b.id)).toEqual(['diwali']);
    expect(site.body.home.featuredCompanies[0]).toMatchObject({ name: 'Lumen Health' });
  });

  it('publishes pages with clean HTML and lists footer pages', async () => {
    const draft = await admin
      .apply(
        ctx.http().post('/admin/cms/pages').send({
          slug: 'about-us',
          title: 'About us',
          bodyHtml: '<h1>Who we are</h1><p>We hire.</p><script>alert(1)</script>',
          showInFooter: true,
        }),
      )
      .expect(201);
    expect(draft.body.bodyHtml).toBe('<h2>Who we are</h2><p>We hire.</p>');
    // Drafts stay private.
    await ctx.http().get('/public/site/pages/about-us').expect(404);
    await admin
      .apply(
        ctx
          .http()
          .post('/admin/cms/pages')
          .send({ slug: 'about-us', title: 'Duplicate', bodyHtml: '<p>x</p>' }),
      )
      .expect(409);
    await admin
      .apply(
        ctx
          .http()
          .post('/admin/cms/pages')
          .send({ slug: 'jobs', title: 'Clash', bodyHtml: '<p>x</p>' }),
      )
      .expect(400);

    await admin
      .apply(
        ctx
          .http()
          .put(`/admin/cms/pages/${draft.body.id}`)
          .send({ ...draft.body, published: true, version: draft.body.version }),
      )
      .expect(200);
    const page = await ctx.http().get('/public/site/pages/about-us').expect(200);
    expect(page.body).toMatchObject({
      title: 'About us',
      bodyHtml: '<h2>Who we are</h2><p>We hire.</p>',
    });
    const site = await ctx.http().get('/public/site').expect(200);
    expect(site.body.footer).toEqual([{ slug: 'about-us', title: 'About us' }]);

    await admin
      .apply(
        ctx
          .http()
          .put(`/admin/cms/pages/${draft.body.id}`)
          .send({ ...draft.body, version: draft.body.version }),
      )
      .expect(409);
    await admin.apply(ctx.http().delete(`/admin/cms/pages/${draft.body.id}`)).expect(204);
    await ctx.http().get('/public/site/pages/about-us').expect(404);
    expect(
      await ctx.prisma.auditLog.count({
        where: { entityId: draft.body.id, action: { startsWith: 'cms.page.' } },
      }),
    ).toBe(3);
  });
});
