import { newId } from '@recruit/contracts';
import { CookieJar } from './support/cookie-jar';
import { TestContext, totp } from './support/test-context';

const VALID_GSTIN = '27AAPFU0939F1ZV';

describe('Client organizations and onboarding (e2e)', () => {
  let ctx: TestContext;
  let admin: CookieJar;
  let kamId: string;
  let kam: CookieJar;

  beforeAll(async () => {
    ctx = await TestContext.create();
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    const kamUser = await ctx.createUser({ roleKey: 'account_manager' });
    kamId = kamUser.id;
    kam = await ctx.signIn(kamUser);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const createOrg = (body: Record<string, unknown>) =>
    admin.apply(ctx.http().post('/admin/orgs')).send(body);

  describe('creating clients', () => {
    it('creates a client with GSTIN, address and account manager', async () => {
      const res = await createOrg({
        name: 'Acme Technologies',
        legalName: 'Acme Technologies Private Limited',
        gstin: ' 27aapfu0939f1zv ',
        website: 'acme.in',
        billingAddress: {
          line1: '4th Floor, Prestige Tower',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
        },
        accountManagerId: kamId,
      }).expect(201);

      expect(res.body).toMatchObject({
        name: 'Acme Technologies',
        gstin: VALID_GSTIN,
        website: 'https://acme.in',
        status: 'active',
        accountManager: { id: kamId },
        userCount: 0,
        version: 1,
      });
      const audit = await ctx.prisma.auditLog.findFirst({
        where: { action: 'organizations.org.created' },
      });
      expect(audit?.entityId).toBe(res.body.id);
    });

    it('rejects an invalid GSTIN with a helpful message', async () => {
      const res = await createOrg({ name: 'Typo Ltd', gstin: '27AAPFU0939F1ZW' }).expect(400);
      expect(res.body.error.details.issues[0]).toMatchObject({
        path: 'gstin',
        message: expect.stringMatching(/not valid/),
      });
    });

    it('refuses a GSTIN that another client already uses', async () => {
      const res = await createOrg({ name: 'Acme Duplicate', gstin: VALID_GSTIN }).expect(409);
      expect(res.body.error.code).toBe('GSTIN_ALREADY_REGISTERED');
    });

    it('only lets account managers own a client', async () => {
      const recruiter = await ctx.createUser({ roleKey: 'recruiter' });
      const res = await createOrg({ name: 'Wrong Owner', accountManagerId: recruiter.id }).expect(
        422,
      );
      expect(res.body.error).toMatchObject({
        code: 'NOT_ASSIGNABLE',
        details: { field: 'accountManagerId' },
      });
    });

    it('is reserved for platform admins', async () => {
      await kam.apply(ctx.http().post('/admin/orgs')).send({ name: 'Nope' }).expect(403);
    });
  });

  describe('reading clients by scope', () => {
    it('account managers see only the clients they manage', async () => {
      const mine = await createOrg({ name: 'Managed By Kam', accountManagerId: kamId }).expect(201);
      const other = await createOrg({ name: 'Someone Else Client' }).expect(201);

      const asKam = await kam.apply(ctx.http().get('/admin/orgs')).expect(200);
      const names = asKam.body.items.map((o: { name: string }) => o.name);
      expect(names).toContain('Managed By Kam');
      expect(names).not.toContain('Someone Else Client');

      await kam.apply(ctx.http().get(`/admin/orgs/${mine.body.id}`)).expect(200);
      await kam.apply(ctx.http().get(`/admin/orgs/${other.body.id}`)).expect(404);

      const asAdmin = await admin.apply(ctx.http().get('/admin/orgs?q=someone')).expect(200);
      expect(asAdmin.body.items.map((o: { name: string }) => o.name)).toEqual([
        'Someone Else Client',
      ]);
    });

    it('recruiters cannot read clients here', async () => {
      const recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
      await recruiter.apply(ctx.http().get('/admin/orgs')).expect(403);
    });
  });

  describe('client onboarding and archiving', () => {
    it('invites a client admin who signs in to the client portal; archiving locks them out', async () => {
      const org = (
        await createOrg({ name: 'Northwind Retail', accountManagerId: kamId }).expect(201)
      ).body;

      const invited = await admin
        .apply(ctx.http().post(`/admin/orgs/${org.id}/users`))
        .send({ email: 'hr@northwind.test', fullName: 'Divya Rao', roleKeys: ['client_admin'] })
        .expect(201);
      expect(invited.body).toMatchObject({ status: 'invited', roles: [{ key: 'client_admin' }] });
      const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: invited.body.id } });
      expect(user).toMatchObject({ userType: 'client', orgId: org.id });

      // Internal roles cannot be given to client users.
      await admin
        .apply(ctx.http().post(`/admin/orgs/${org.id}/users`))
        .send({ email: 'x@northwind.test', fullName: 'X', roleKeys: ['super_admin'] })
        .expect(400);

      // Accept the invite and enrol 2FA.
      const token = await ctx.linkToken(user.id, 'invite');
      const accepted = await ctx
        .http()
        .post('/auth/invites/accept')
        .send({ token, password: 'Northwind-Pass-42' })
        .expect(200);
      const setup = await ctx
        .http()
        .post('/auth/mfa/setup')
        .send({ setupToken: accepted.body.setupToken });
      const signedIn = await ctx
        .http()
        .post('/auth/mfa/confirm')
        .send({ setupToken: accepted.body.setupToken, code: totp(setup.body.secret) })
        .expect(200);
      const client = new CookieJar().store(signedIn);
      await client.apply(ctx.http().get('/auth/me')).expect(200);

      const detail = await admin.apply(ctx.http().get(`/admin/orgs/${org.id}`)).expect(200);
      expect(detail.body.userCount).toBe(1);

      // Archive: the session dies at once and sign-in is refused.
      await admin
        .apply(ctx.http().patch(`/admin/orgs/${org.id}`))
        .send({ version: detail.body.version, status: 'archived' })
        .expect(200);
      await client.apply(ctx.http().get('/auth/me')).expect(401);
      const login = await ctx
        .http()
        .post('/auth/login')
        .send({ portal: 'client', email: 'hr@northwind.test', password: 'Northwind-Pass-42' })
        .expect(401);
      expect(login.body.error.code).toBe('INVALID_CREDENTIALS');
      await admin
        .apply(ctx.http().post(`/admin/orgs/${org.id}/users`))
        .send({ email: 'late@northwind.test', fullName: 'Late', roleKeys: ['interviewer'] })
        .expect(422);

      // Restore: they can sign in again.
      await admin
        .apply(ctx.http().patch(`/admin/orgs/${org.id}`))
        .send({ version: detail.body.version + 1, status: 'active' })
        .expect(200);
      const again = await ctx
        .http()
        .post('/auth/login')
        .send({ portal: 'client', email: 'hr@northwind.test', password: 'Northwind-Pass-42' })
        .expect(200);
      expect(again.body.status).toBe('mfa_required');
    });

    it('detects concurrent edits through the version', async () => {
      const org = (await createOrg({ name: 'Versioned Co' }).expect(201)).body;
      await admin
        .apply(ctx.http().patch(`/admin/orgs/${org.id}`))
        .send({ version: 1, name: 'Versioned Co Ltd' })
        .expect(200);
      const stale = await admin
        .apply(ctx.http().patch(`/admin/orgs/${org.id}`))
        .send({ version: 1, status: 'on_hold' })
        .expect(409);
      expect(stale.body.error.code).toBe('CONFLICT');
    });
  });

  describe('client admins manage their own team (FR-CLI-02)', () => {
    let orgA: string;
    let orgB: string;
    let clientAdmin: CookieJar;
    let orgBUserId: string;

    beforeAll(async () => {
      orgA = (await createOrg({ name: 'Team Org A' }).expect(201)).body.id;
      orgB = (await createOrg({ name: 'Team Org B' }).expect(201)).body.id;
      clientAdmin = await ctx.signIn(
        await ctx.createUser({ roleKey: 'client_admin', userType: 'client', orgId: orgA }),
        'client',
      );
      orgBUserId = (
        await ctx.createUser({ roleKey: 'hiring_manager', userType: 'client', orgId: orgB })
      ).id;
    });

    it('lists and invites users only within their own organization', async () => {
      const invited = await clientAdmin
        .apply(ctx.http().post('/client/users'))
        .send({ email: 'manager@team-a.test', fullName: 'Arjun Das', roleKeys: ['hiring_manager'] })
        .expect(201);
      const created = await ctx.prisma.user.findUniqueOrThrow({ where: { id: invited.body.id } });
      expect(created.orgId).toBe(orgA);

      const list = await clientAdmin.apply(ctx.http().get('/client/users')).expect(200);
      const emails = list.body.items.map((u: { email: string }) => u.email);
      expect(emails).toContain('manager@team-a.test');
      expect(list.body.items.every((u: { id: string }) => u.id !== orgBUserId)).toBe(true);
    });

    it("cannot touch another organization's users", async () => {
      const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: orgBUserId } });
      const res = await clientAdmin
        .apply(ctx.http().patch(`/client/users/${orgBUserId}`))
        .send({ version: row.version, status: 'disabled' })
        .expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
      await clientAdmin.apply(ctx.http().post(`/client/users/${orgBUserId}/reset-mfa`)).expect(404);
    });

    it('cannot hand out staff roles', async () => {
      await clientAdmin
        .apply(ctx.http().post('/client/users'))
        .send({ email: 'sneaky@team-a.test', fullName: 'Sneaky', roleKeys: ['super_admin'] })
        .expect(400);
    });

    it('hiring managers and staff cannot use the client team endpoints', async () => {
      const manager = await ctx.signIn(
        await ctx.createUser({ roleKey: 'hiring_manager', userType: 'client', orgId: orgA }),
        'client',
      );
      await manager
        .apply(ctx.http().post('/client/users'))
        .send({ email: 'a@b.test', fullName: 'A', roleKeys: ['interviewer'] })
        .expect(403);
      await admin.apply(ctx.http().get('/client/users')).expect(403);
    });
  });

  describe('recruiter teams', () => {
    it('creates, edits and deletes a team; leads see only their own teams', async () => {
      const lead = await ctx.createUser({ roleKey: 'team_lead' });
      const otherLead = await ctx.createUser({ roleKey: 'team_lead' });
      const r1 = await ctx.createUser({ roleKey: 'recruiter' });
      const r2 = await ctx.createUser({ roleKey: 'recruiter' });

      const team = await admin
        .apply(ctx.http().post('/admin/teams'))
        .send({ name: 'Tech Hiring North', leadUserId: lead.id, memberIds: [r1.id] })
        .expect(201);
      expect(team.body).toMatchObject({ lead: { id: lead.id }, members: [{ id: r1.id }] });
      await admin
        .apply(ctx.http().post('/admin/teams'))
        .send({ name: 'Sales Hiring', leadUserId: otherLead.id })
        .expect(201);

      await admin
        .apply(ctx.http().post('/admin/teams'))
        .send({ name: 'Tech Hiring North', leadUserId: lead.id })
        .expect(409);
      const notLead = await admin
        .apply(ctx.http().post('/admin/teams'))
        .send({ name: 'Bad Lead', leadUserId: r2.id })
        .expect(422);
      expect(notLead.body.error.details.field).toBe('leadUserId');

      const updated = await admin
        .apply(ctx.http().patch(`/admin/teams/${team.body.id}`))
        .send({ version: team.body.version, memberIds: [r1.id, r2.id] })
        .expect(200);
      expect(updated.body.members).toHaveLength(2);

      const asLead = await (
        await ctx.signIn(lead)
      )
        .apply(ctx.http().get('/admin/teams'))
        .expect(200);
      expect(asLead.body.map((t: { name: string }) => t.name)).toEqual(['Tech Hiring North']);

      await admin.apply(ctx.http().delete(`/admin/teams/${team.body.id}`)).expect(204);
      const after = await admin.apply(ctx.http().get('/admin/teams')).expect(200);
      expect(after.body.map((t: { name: string }) => t.name)).not.toContain('Tech Hiring North');
      await admin.apply(ctx.http().delete(`/admin/teams/${newId()}`)).expect(404);
    });
  });
});
