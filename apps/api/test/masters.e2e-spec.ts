import { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Master data (e2e)', () => {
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

  const list = (type: string, query: Record<string, string | number> = {}) =>
    admin.apply(ctx.http().get(`/admin/masters/${type}`)).query(query);
  const create = (type: string, body: Record<string, unknown>) =>
    admin.apply(ctx.http().post(`/admin/masters/${type}`)).send(body);
  const update = (type: string, id: string, body: Record<string, unknown>) =>
    admin.apply(ctx.http().patch(`/admin/masters/${type}/${id}`)).send(body);
  const lookup = (jar: CookieJar, type: string, query: Record<string, string | number> = {}) =>
    jar.apply(ctx.http().get(`/masters/${type}`)).query(query);

  async function stateId(name: string): Promise<string> {
    const res = await list('locations', { kind: 'state', q: name }).expect(200);
    const state = res.body.items.find((item: { name: string }) => item.name === name);
    return state.id as string;
  }

  describe('admin list', () => {
    it('pages through the seeded skills in display order', async () => {
      const first = await list('skills', { limit: 20 }).expect(200);
      expect(first.body.items).toHaveLength(20);
      expect(first.body.nextCursor).toBe('20');
      const second = await list('skills', { limit: 20, cursor: first.body.nextCursor }).expect(200);
      const ids = new Set(first.body.items.map((item: { id: string }) => item.id));
      expect(second.body.items.some((item: { id: string }) => ids.has(item.id))).toBe(false);
    });

    it('searches names and aliases', async () => {
      const byAlias = await list('skills', { q: 'k8s' }).expect(200);
      expect(byAlias.body.items.map((item: { name: string }) => item.name)).toEqual(['Kubernetes']);
    });

    it('filters cities by state and shows the state on each city', async () => {
      const res = await list('locations', {
        kind: 'city',
        parentId: await stateId('Karnataka'),
      }).expect(200);
      expect(res.body.items.length).toBeGreaterThan(0);
      expect(res.body.items[0]).toMatchObject({
        kind: 'city',
        parent: { name: 'Karnataka' },
      });
    });

    it('rejects an unknown type', async () => {
      await list('colours').expect(400);
    });

    it('is reserved for admins', async () => {
      await recruiter.apply(ctx.http().get('/admin/masters/skills')).expect(403);
    });
  });

  describe('creating', () => {
    it('adds a skill, lower-cases aliases and audits it', async () => {
      const res = await create('skills', { name: 'Solidity', aliases: ['SOL', 'sol'] }).expect(201);
      expect(res.body).toMatchObject({
        name: 'Solidity',
        slug: 'solidity',
        aliases: ['sol'],
        isActive: true,
        version: 1,
      });
      const audit = await ctx.prisma.auditLog.findFirst({
        where: { action: 'masters.master.created', entityId: `skills:${res.body.id}` },
      });
      expect(audit?.after).toMatchObject({ type: 'skills', name: 'Solidity' });
    });

    it('refuses a name that slugs to an existing row', async () => {
      const res = await create('skills', { name: 'node JS' }).expect(409);
      expect(res.body.error.code).toBe('MASTER_DUPLICATE');
      expect(res.body.error.details.issues[0].path).toBe('name');
    });

    it('keeps C, C# and C++ apart', async () => {
      const res = await list('skills', { q: 'C' }).expect(200);
      const names = res.body.items.map((item: { name: string }) => item.name);
      expect(names).toEqual(expect.arrayContaining(['C', 'C#', 'C++']));
    });

    it('allows the same city name in two states', async () => {
      const bihar = await stateId('Bihar');
      const maharashtra = await stateId('Maharashtra');
      const a = await create('locations', { name: 'Aurangabad', kind: 'city', parentId: bihar });
      const b = await create('locations', {
        name: 'Aurangabad',
        kind: 'city',
        parentId: maharashtra,
      });
      expect([a.status, b.status]).toEqual([201, 201]);
      expect(a.body.slug).toBe('aurangabad-bihar');
      expect(b.body.parent.name).toBe('Maharashtra');
    });

    it('requires a state for a city, and that it is a state', async () => {
      const missing = await create('locations', { name: 'Nowhere', kind: 'city' }).expect(400);
      expect(missing.body.error.details.issues[0].path).toBe('parentId');

      const cities = await list('locations', { kind: 'city', q: 'Pune' }).expect(200);
      const notAState = await create('locations', {
        name: 'Hinjewadi',
        kind: 'city',
        parentId: cities.body.items[0].id,
      }).expect(400);
      expect(notAState.body.error.details.issues[0]).toMatchObject({ path: 'parentId' });
    });

    it('requires a category for reason codes, and lets names repeat across categories', async () => {
      await create('reason-codes', { name: 'Salary mismatch' }).expect(400);
      await create('reason-codes', {
        name: 'Salary mismatch',
        category: 'client_rejection',
      }).expect(201);
      await create('reason-codes', { name: 'Salary mismatch', category: 'candidate_drop' }).expect(
        201,
      );
    });

    it('rejects fields that do not belong to the type', async () => {
      const res = await create('skills', { name: 'Haskell', category: 'job_closure' }).expect(400);
      expect(res.body.error.details.issues[0].path).toBe('category');
    });
  });

  describe('updating', () => {
    it('renames with optimistic locking and records before/after', async () => {
      const created = await create('designations', { name: 'Growth Hacker' }).expect(201);
      const renamed = await update('designations', created.body.id, {
        version: 1,
        name: 'Growth Marketer',
        aliases: ['growth hacker'],
      }).expect(200);
      expect(renamed.body).toMatchObject({ slug: 'growth-marketer', version: 2 });

      const stale = await update('designations', created.body.id, {
        version: 1,
        name: 'Something else',
      }).expect(409);
      expect(stale.body.error.code).toBe('CONFLICT');

      const audit = await ctx.prisma.auditLog.findFirst({
        where: { action: 'masters.master.updated', entityId: `designations:${created.body.id}` },
      });
      expect(audit?.before).toMatchObject({ name: 'Growth Hacker' });
      expect(audit?.after).toMatchObject({ name: 'Growth Marketer', aliases: ['growth hacker'] });
    });

    it('only moves cities between states', async () => {
      const state = await stateId('Goa');
      await update('locations', state, { version: 1, parentId: state }).expect(400);
    });

    it('returns 404 for an unknown id', async () => {
      await update('skills', '999999999', { version: 1, name: 'Ghost' }).expect(404);
    });
  });

  describe('typeahead', () => {
    it('is open to any signed-in user and ranks prefix matches first', async () => {
      const res = await lookup(recruiter, 'skills', { q: 'java' }).expect(200);
      expect(res.body[0].name).toBe('Java');
      expect(res.body.map((option: { name: string }) => option.name)).toContain('JavaScript');
    });

    it('finds rows by alias and shows the state next to a city', async () => {
      const res = await lookup(recruiter, 'locations', { q: 'bangalore', kind: 'city' }).expect(
        200,
      );
      expect(res.body).toEqual([{ id: expect.any(String), name: 'Bengaluru', hint: 'Karnataka' }]);
    });

    it('requires a session', async () => {
      await ctx.http().get('/masters/skills').expect(401);
    });

    it('drops deactivated rows at once, despite the cache', async () => {
      const created = await create('skills', { name: 'Fortran' }).expect(201);
      const before = await lookup(recruiter, 'skills', { q: 'fortran' }).expect(200);
      expect(before.body).toHaveLength(1);

      await update('skills', created.body.id, { version: 1, isActive: false }).expect(200);
      const after = await lookup(recruiter, 'skills', { q: 'fortran' }).expect(200);
      expect(after.body).toHaveLength(0);

      const inactive = await list('skills', { q: 'fortran', status: 'inactive' }).expect(200);
      expect(inactive.body.items).toHaveLength(1);
    });

    it('hides cities of a deactivated state', async () => {
      const state = await create('locations', {
        name: 'Test State',
        kind: 'state',
        stateCode: '97',
      }).expect(201);
      await create('locations', {
        name: 'Test City',
        kind: 'city',
        parentId: state.body.id,
      }).expect(201);
      expect((await lookup(recruiter, 'locations', { q: 'test city' })).body).toHaveLength(1);
      await update('locations', state.body.id, { version: 1, isActive: false }).expect(200);
      expect((await lookup(recruiter, 'locations', { q: 'test city' })).body).toHaveLength(0);
    });
  });
});
