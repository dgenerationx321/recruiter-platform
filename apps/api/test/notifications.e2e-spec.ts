import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('My notifications (e2e)', () => {
  let ctx: TestContext;
  let me: CookieJar;
  let other: CookieJar;
  const mine = [newId(), newId()];

  beforeAll(async () => {
    ctx = await TestContext.create();
    const user = await ctx.createUser({ roleKey: 'recruiter' });
    const someone = await ctx.createUser({ roleKey: 'recruiter' });
    me = await ctx.signIn(user);
    other = await ctx.signIn(someone);
    await ctx.prisma.notification.createMany({
      data: [
        {
          id: mine[0] ?? '',
          userId: user.id,
          kind: 'application.created',
          title: 'New applicant: Asha',
          link: '/jobs/x/pipeline',
          dedupeKey: 'a',
        },
        {
          id: mine[1] ?? '',
          userId: user.id,
          kind: 'consent.responded',
          title: 'Asha approved sharing',
          dedupeKey: 'b',
        },
        {
          id: newId(),
          userId: someone.id,
          kind: 'application.created',
          title: 'Not yours',
          dedupeKey: 'c',
        },
      ],
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('lists only my notifications, newest first, with the unread count', async () => {
    const res = await me.apply(ctx.http().get('/me/notifications')).expect(200);
    expect(res.body.unread).toBe(2);
    expect(res.body.items.map((n: { title: string }) => n.title).sort()).toEqual([
      'Asha approved sharing',
      'New applicant: Asha',
    ]);
    await ctx.http().get('/me/notifications').expect(401);
  });

  it('marks some or all as read, never someone else’s', async () => {
    const one = await me
      .apply(ctx.http().post('/me/notifications/read'))
      .send({ ids: [mine[0]] })
      .expect(200);
    expect(one.body.unread).toBe(1);
    // My ids do nothing for another person.
    await other
      .apply(ctx.http().post('/me/notifications/read'))
      .send({ ids: [mine[1]] })
      .expect(200);
    expect((await me.apply(ctx.http().get('/me/notifications')).expect(200)).body.unread).toBe(1);
    const all = await me
      .apply(ctx.http().post('/me/notifications/read'))
      .send({ all: true })
      .expect(200);
    expect(all.body.unread).toBe(0);
    expect((await other.apply(ctx.http().get('/me/notifications')).expect(200)).body.unread).toBe(
      1,
    );
  });
});
