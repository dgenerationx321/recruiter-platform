import { expect, type Page, test } from '@playwright/test';
import {
  createClient,
  createUser,
  PASSWORD,
  setCandidateMethods,
  signInThroughUi,
  totp,
  URLS,
} from '../support/stack';

/**
 * Design review captures: every auth screen at phone, tablet and desktop widths, saved to
 * e2e/screenshots (git-ignored). Run with `pnpm --filter @recruit/e2e screenshots`.
 */
const WIDTHS = [
  { name: 'mobile', width: 360, height: 780 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];

async function shoot(page: Page, name: string) {
  for (const size of WIDTHS) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.waitForTimeout(250);
    // No horizontal scrolling at any width.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `${name} overflows at ${size.width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `screenshots/${name}-${size.name}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test('capture admin screens', async ({ page }) => {
  test.setTimeout(240_000);
  const run = Date.now().toString(36);
  const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
  await createUser({ roleKey: 'account_manager', fullName: 'Vikram Singh' });
  const lead = await createUser({ roleKey: 'team_lead', fullName: 'Neha Kapoor' });
  const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Rohan Iyer' });
  await createUser({ roleKey: 'screener', fullName: 'Priya Nair' });

  await page.goto(`${URLS.internal}/login`);
  await page.getByLabel('Work email').fill(admin.email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Verification code').fill(totp(admin.totpSecret as string));
  await expect(page.getByRole('heading', { name: /Good/ })).toBeVisible();

  // Some data so lists are not empty.
  const api = page.request;
  const csrf = (await page.context().cookies()).find((c) => c.name === 'rp_csrf')?.value ?? '';
  const headers = { 'x-csrf-token': csrf };
  const am = await (
    await api.get(`${URLS.api}/admin/users?roleKey=account_manager&limit=1`)
  ).json();
  const created = await (
    await api.post(`${URLS.api}/admin/orgs`, {
      headers,
      data: {
        name: `Acme Technologies ${run}`,
        legalName: 'Acme Technologies Private Limited',
        accountManagerId: am.items[0]?.id,
        billingAddress: {
          line1: '4th Floor, Prestige Tower',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
        },
      },
    })
  ).json();
  await api.post(`${URLS.api}/admin/orgs/${created.id}/users`, {
    headers,
    data: { email: `hr.${run}@acme.test`, fullName: 'Meera Iyer', roleKeys: ['client_admin'] },
  });
  await api.post(`${URLS.api}/admin/teams`, {
    headers,
    data: { name: `Tech Hiring ${run}`, leadUserId: lead.id, memberIds: [recruiter.id] },
  });

  await page.goto(`${URLS.internal}/admin/orgs`);
  await expect(
    page.getByRole('link', { name: new RegExp(`Acme Technologies ${run}`) }).first(),
  ).toBeVisible();
  await shoot(page, 'admin-clients');

  await page.goto(`${URLS.internal}/admin/orgs/${created.id}`);
  await expect(page.getByRole('heading', { name: `Acme Technologies ${run}` })).toBeVisible();
  await shoot(page, 'admin-client-detail');

  await page.goto(`${URLS.internal}/admin/orgs/new`);
  await page.getByRole('button', { name: 'Create client' }).click();
  await shoot(page, 'admin-client-new-errors');

  await page.goto(`${URLS.internal}/admin/users`);
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();
  await shoot(page, 'admin-users');
  await page.getByRole('button', { name: 'Invite teammate' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot(page, 'admin-invite-dialog');
  await page.keyboard.press('Escape');

  await page.goto(`${URLS.internal}/admin/teams`);
  await expect(page.getByText(`Tech Hiring ${run}`)).toBeVisible();
  await shoot(page, 'admin-teams');

  await page.goto(`${URLS.internal}/admin/masters/skills`);
  await expect(page.getByRole('row', { name: /Amazon Web Services/ })).toBeVisible();
  await shoot(page, 'admin-masters-skills');
  await page.getByRole('button', { name: 'Add skill' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot(page, 'admin-master-dialog');
  await page.keyboard.press('Escape');

  await page.goto(`${URLS.internal}/admin/masters/locations`);
  await page.getByLabel('Filter by type').selectOption('city');
  await expect(page.getByRole('row', { name: /Bengaluru/ })).toBeVisible();
  await shoot(page, 'admin-masters-locations');

  await page.goto(`${URLS.internal}/admin/masters/reason-codes`);
  await expect(page.getByRole('row', { name: /Skills mismatch/ })).toBeVisible();
  await shoot(page, 'admin-masters-reasons');

  await page.goto(`${URLS.internal}/admin/audit-logs`);
  const orgCreated = page.getByRole('row', { name: /organizations\.org\.created/ }).first();
  await expect(orgCreated).toBeVisible();
  await shoot(page, 'admin-audit-log');
  await orgCreated.getByRole('button').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot(page, 'admin-audit-entry');
});

test('capture auth screens', async ({ page }) => {
  test.setTimeout(240_000);
  await setCandidateMethods({ smsOtp: true, emailOtp: true });

  await page.goto(`${URLS.internal}/login`);
  await shoot(page, 'internal-login');

  await page.getByRole('button', { name: 'Continue' }).click();
  await shoot(page, 'internal-login-errors');

  const fresh = await createUser({ roleKey: 'recruiter', mfa: false });
  await page.getByLabel('Work email').fill(fresh.email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible();
  await shoot(page, 'internal-2fa-setup');

  const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
  await page.context().clearCookies();
  await page.goto(`${URLS.internal}/login`);
  await page.getByLabel('Work email').fill(admin.email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Verification code')).toBeVisible();
  await shoot(page, 'internal-2fa-code');
  await page.getByLabel('Verification code').fill(totp(admin.totpSecret as string));
  await expect(page.getByRole('heading', { name: /Good/ })).toBeVisible();
  await shoot(page, 'internal-home');

  await page.goto(`${URLS.internal}/account/security`);
  await expect(page.getByText('This device')).toBeVisible();
  await shoot(page, 'internal-account-security');

  await page.goto(`${URLS.internal}/admin/settings/sign-in`);
  await expect(page.getByRole('switch', { name: /SMS code/ })).toBeVisible();
  await shoot(page, 'internal-sign-in-methods');

  await page.goto(`${URLS.internal}/forgot-password`);
  await shoot(page, 'internal-forgot-password');

  await page.goto(`${URLS.client}/login`);
  await shoot(page, 'client-login');

  await page.goto(`${URLS.candidate}/`);
  await shoot(page, 'candidate-home');

  await page.goto(`${URLS.candidate}/login`);
  await expect(page.getByRole('tab', { name: 'Mobile' })).toBeVisible();
  await shoot(page, 'candidate-login');

  await page.getByRole('tab', { name: 'Email' }).click();
  await page.getByLabel('Email address').fill(`shots.${Date.now()}@example.com`);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the code' })).toBeVisible();
  await shoot(page, 'candidate-code');

  await setCandidateMethods({ smsOtp: false, emailOtp: true });
});

test('capture job screens', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const run = Date.now().toString(36);
  const clientId = await createClient(`Orion Fintech ${run}`);
  const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
  const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Rohan Iyer' });
  const screener = await createUser({ roleKey: 'screener', fullName: 'Priya Nair' });
  const manager = await createUser({
    roleKey: 'client_admin',
    userType: 'client',
    orgId: clientId,
    fullName: 'Kavya Rao',
  });
  await signInThroughUi(page, URLS.internal, admin);

  const api = page.request;
  const csrf = (await page.context().cookies()).find((c) => c.name === 'rp_csrf')?.value ?? '';
  const headers = { 'x-csrf-token': csrf };
  const lookup = async (type: string, q: string) =>
    (
      (await (await api.get(`${URLS.api}/masters/${type}?q=${encodeURIComponent(q)}`)).json()) as {
        id: string;
      }[]
    )[0]?.id;
  const description =
    '<h2>About the role</h2><p>Own payment APIs used by millions of merchants across India. ' +
    'You will design services, review code and mentor two engineers.</p><h3>What you will do</h3>' +
    '<ul><li>Build services in Java and Spring Boot</li><li>Run them on Kubernetes</li>' +
    '<li>Work with product on the roadmap</li></ul>';
  const specs = [
    ['Senior Java Developer', 'java', 'pune', 'urgent', true],
    ['Frontend Engineer (React)', 'react', 'bengaluru', 'high', true],
    ['Accounts Executive', 'tally', 'mumbai', 'normal', false],
    ['Store Operations Manager', 'retail', 'hyderabad', 'normal', false],
  ] as const;
  for (const [title, skill, city, priority, publish] of specs) {
    const job = await (
      await api.post(`${URLS.api}/internal/jobs`, {
        headers,
        data: {
          clientOrgId: clientId,
          title,
          description,
          minExpMonths: 48,
          maxExpMonths: 96,
          minCtcPaise: 18_00_000_00,
          maxCtcPaise: 28_00_000_00,
          openings: 2,
          workMode: 'hybrid',
          priority,
          slaHours: 48,
          skills: [{ skillId: await lookup('skills', skill), isMustHave: true, weight: 5 }],
          locationIds: [await lookup('locations', city)],
          questions: [
            {
              prompt: 'Can you join within 30 days?',
              type: 'yes_no',
              isKnockout: true,
              expectedAnswer: 'yes',
            },
          ],
        },
      })
    ).json();
    if (publish) {
      const live = await (
        await api.post(`${URLS.api}/internal/jobs/${job.id}/publish`, {
          headers,
          data: { version: job.version },
        })
      ).json();
      await api.put(`${URLS.api}/internal/jobs/${job.id}/assignments`, {
        headers,
        data: {
          version: live.version,
          assignments: [
            { userId: recruiter.id, role: 'recruiter' },
            { userId: screener.id, role: 'screener' },
          ],
        },
      });
    } else {
      await api.post(`${URLS.api}/internal/jobs/${job.id}/submit`, {
        headers,
        data: { version: job.version },
      });
    }
  }

  await page.goto(`${URLS.internal}/jobs`);
  await expect(page.getByRole('link', { name: /Senior Java Developer/ }).first()).toBeVisible();
  await shoot(page, 'jobs-internal-list');
  await page.goto(`${URLS.internal}/jobs/approvals`);
  await expect(page.getByText('Accounts Executive').first()).toBeVisible();
  await shoot(page, 'jobs-approvals');
  await page.goto(`${URLS.internal}/jobs/workload`);
  await expect(page.getByText('Rohan Iyer').first()).toBeVisible();
  await shoot(page, 'jobs-workload');
  await page.goto(`${URLS.internal}/jobs`);
  await page
    .getByRole('link', { name: /Senior Java Developer/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'Senior Java Developer' })).toBeVisible();
  await shoot(page, 'jobs-internal-detail');
  await page.getByRole('button', { name: 'Assign' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot(page, 'jobs-assign-dialog');
  await page.keyboard.press('Escape');
  await page.goto(`${URLS.internal}/jobs/new`);
  await expect(page.getByLabel('Job title')).toBeVisible();
  await shoot(page, 'jobs-internal-new');

  const client = await browser.newPage();
  await signInThroughUi(client, URLS.client, manager);
  await client.goto(`${URLS.client}/jobs`);
  await expect(client.getByRole('link', { name: /Senior Java Developer/ }).first()).toBeVisible();
  await shoot(client, 'jobs-client-list');
  await client
    .getByRole('link', { name: /Accounts Executive/ })
    .first()
    .click();
  await expect(client.getByText('Waiting for approval')).toBeVisible();
  await shoot(client, 'jobs-client-detail');
  await client.goto(`${URLS.client}/jobs/new`);
  await client.getByLabel('Job title').fill('Data Analyst');
  await client.getByRole('button', { name: 'Add question' }).click();
  await client.getByLabel('Question', { exact: true }).fill('Which city do you prefer?');
  await client.getByLabel('Answer type').selectOption('choice');
  await client.getByLabel('Choices').fill('Pune, Mumbai, ');
  await client.getByText('Knockout question').click();
  await shoot(client, 'jobs-client-new');
  await client.close();
});

test('capture candidate screens', async ({ page }) => {
  test.setTimeout(240_000);
  const run = Date.now().toString(36);
  const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Rohan Iyer' });
  await signInThroughUi(page, URLS.internal, recruiter);

  const api = page.request;
  const csrf = (await page.context().cookies()).find((c) => c.name === 'rp_csrf')?.value ?? '';
  const headers = { 'x-csrf-token': csrf };
  const lookup = async (type: string, q: string) =>
    (
      (await (await api.get(`${URLS.api}/masters/${type}?q=${encodeURIComponent(q)}`)).json()) as {
        id: string;
      }[]
    )[0]?.id ?? '';
  const [java, spring, kafka, react, pune, bengaluru] = await Promise.all([
    lookup('skills', 'java'),
    lookup('skills', 'spring'),
    lookup('skills', 'kafka'),
    lookup('skills', 'react'),
    lookup('locations', 'pune'),
    lookup('locations', 'bengaluru'),
  ]);
  // A fresh number each run: dedupe refuses a phone that is already on file.
  const mobile = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  const people = [
    {
      fullName: `Riya Sharma ${run}`,
      email: `riya.${run}@example.com`,
      phone: mobile(),
      headline: 'Senior Java developer, payments and lending',
      currentTitle: 'Senior Software Engineer',
      currentCompany: 'Paytm',
      totalExpMonths: 78,
      currentCtcPaise: 24_00_000_00,
      expectedCtcPaise: 32_00_000_00,
      noticeDays: 30,
      currentLocationId: pune,
      preferredLocationIds: [pune, bengaluru],
      workModes: ['hybrid', 'remote'],
      summary:
        'Builds payment services in Java and Spring Boot. Led the move to Kafka-based settlement.',
      skills: [
        { skillId: java, years: 6 },
        { skillId: spring, years: 5 },
        { skillId: kafka, years: 3 },
      ],
      experiences: [
        {
          title: 'Senior Software Engineer',
          company: 'Paytm',
          startMonth: '2022-04',
          isCurrent: true,
          description: 'Owns the settlement service: 2M transactions a day.',
        },
        {
          title: 'Software Engineer',
          company: 'Infosys',
          startMonth: '2019-07',
          endMonth: '2022-03',
        },
      ],
      educations: [
        {
          degree: 'B.Tech',
          institution: 'College of Engineering, Pune',
          specialization: 'Computer Engineering',
          endYear: 2019,
          grade: '8.4 CGPA',
        },
      ],
    },
    {
      fullName: `Arjun Nair ${run}`,
      email: `arjun.${run}@example.com`,
      currentTitle: 'Frontend Engineer',
      currentCompany: 'Swiggy',
      totalExpMonths: 42,
      currentCtcPaise: 16_00_000_00,
      noticeDays: 60,
      currentLocationId: bengaluru,
      skills: [{ skillId: react, years: 3 }],
    },
    {
      fullName: `Meera Kulkarni ${run}`,
      phone: mobile(),
      currentTitle: 'Java Developer',
      currentCompany: 'TCS',
      totalExpMonths: 30,
      noticeDays: 0,
      currentLocationId: pune,
      skills: [{ skillId: java, years: 2 }],
    },
  ];
  const ids: string[] = [];
  for (const person of people) {
    const res = await api.post(`${URLS.api}/internal/candidates`, { headers, data: person });
    expect(res.status(), await res.text()).toBe(201);
    ids.push(((await res.json()) as { id: string }).id);
  }

  await page.goto(`${URLS.internal}/candidates`);
  await expect(async () => {
    await page.getByRole('searchbox', { name: 'Keywords' }).fill(run);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('link', { name: `Riya Sharma ${run}` })).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 30_000 });
  await page.getByRole('searchbox', { name: 'Keywords' }).fill(`java ${run}`);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('2 candidates')).toBeVisible();
  await shoot(page, 'candidates-search');

  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByRole('button', { name: /^Filters/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/candidates-filters-mobile.png' });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto(`${URLS.internal}/candidates/${ids[0] ?? ''}`);
  await expect(page.getByRole('heading', { name: `Riya Sharma ${run}` })).toBeVisible();
  await shoot(page, 'candidates-detail');
  await page.getByRole('button', { name: 'Reveal contact' }).click();
  await expect(page.getByText('Revealed.')).toBeVisible();
  await page.screenshot({ path: 'screenshots/candidates-detail-revealed-desktop.png' });

  await page.goto(`${URLS.internal}/candidates/${ids[0] ?? ''}/edit`);
  await expect(page.getByLabel('Full name')).toHaveValue(`Riya Sharma ${run}`);
  await shoot(page, 'candidates-edit');

  await page.goto(`${URLS.internal}/candidates/new`);
  await page.getByRole('button', { name: 'Add candidate' }).click();
  await expect(page.getByText('Some details need attention')).toBeVisible();
  await shoot(page, 'candidates-new-errors');

  await page.goto(`${URLS.internal}/candidates/imports`);
  await expect(page.getByRole('heading', { name: 'Import candidates' })).toBeVisible();
  await shoot(page, 'candidates-imports');
  const first = page.getByRole('listitem').getByRole('link').first();
  if (await first.isVisible()) {
    await first.click();
    await expect(page.getByRole('heading', { name: 'Report' })).toBeVisible();
    await shoot(page, 'candidates-import-detail');
  }
});
