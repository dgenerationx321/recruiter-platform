import { CmsBannerSchema, CmsHomeSchema, CmsPageRequestSchema, liveBanners } from './cms';

describe('cms', () => {
  it('fills defaults so an empty home keeps the built-in content', () => {
    const home = CmsHomeSchema.parse({});
    expect(home).toMatchObject({ headline: '', banners: [], featuredCompanies: [] });
    expect(home.popularSearches.length).toBeGreaterThan(0);
  });

  it('accepts site paths and https links only', () => {
    const base = { id: 'diwali', title: 'Diwali hiring' };
    expect(
      CmsBannerSchema.safeParse({ ...base, ctaLabel: 'See jobs', ctaHref: '/jobs?q=sales' })
        .success,
    ).toBe(true);
    expect(
      CmsBannerSchema.safeParse({ ...base, ctaLabel: 'Go', ctaHref: 'javascript:alert(1)' })
        .success,
    ).toBe(false);
    expect(
      CmsBannerSchema.safeParse({ ...base, ctaLabel: 'Go', ctaHref: '//evil.example' }).success,
    ).toBe(false);
    expect(CmsBannerSchema.safeParse({ ...base, ctaLabel: 'Go' }).success).toBe(false);
  });

  it('says what is wrong with a link', () => {
    const r = CmsBannerSchema.safeParse({
      id: 'a',
      title: 'Hi',
      ctaLabel: 'Go',
      ctaHref: 'ftp://x',
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]).toMatchObject({
      path: ['ctaHref'],
      message: 'Use a path such as /jobs, or an https:// address',
    });
  });

  it('shows active banners inside their dates', () => {
    const b = (id: string, extra: object) =>
      CmsBannerSchema.parse({ id, title: 'Banner', ...extra });
    const banners = [
      b('always', {}),
      b('off', { active: false }),
      b('later', { startsOn: '2026-12-20' }),
      b('ended', { endsOn: '2026-12-01' }),
      b('now', { startsOn: '2026-12-01', endsOn: '2026-12-31' }),
    ];
    expect(liveBanners(banners, '2026-12-10').map((x) => x.id)).toEqual(['always', 'now']);
  });

  it('keeps page addresses clean and off reserved paths', () => {
    const page = { title: 'About us', bodyHtml: '<p>Hi</p>' };
    expect(CmsPageRequestSchema.parse({ ...page, slug: 'About-Us' }).slug).toBe('about-us');
    expect(CmsPageRequestSchema.safeParse({ ...page, slug: 'jobs' }).success).toBe(false);
    expect(CmsPageRequestSchema.safeParse({ ...page, slug: 'a b' }).success).toBe(false);
  });
});
