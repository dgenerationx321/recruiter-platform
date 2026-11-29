import { expect, test } from '@playwright/test';
import { createUser, signInThroughUi, totp, URLS, waitForLink } from '../support/stack';

test.describe('Client onboarding from the admin area', () => {
  test('admin adds a client, invites their HR admin, who joins and invites a hiring manager', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const run = Date.now().toString(36);
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
    await createUser({ roleKey: 'account_manager', fullName: `Vikram Singh ${run}` });
    await signInThroughUi(page, URLS.internal, admin);

    await page.getByRole('link', { name: 'Admin' }).click();
    await expect(page.getByRole('heading', { name: 'Clients' })).toBeVisible();
    await page.getByRole('link', { name: 'New client' }).first().click();

    const company = `Zenith Analytics ${run}`;
    await page.getByLabel('Display name').fill(company);
    await page.getByLabel('Registered name').fill(`${company} Private Limited`);
    await page.getByLabel('GSTIN').fill('27AAPFU0939F1ZW');
    await page.getByLabel('GSTIN').blur();
    await expect(
      page.getByText('This GSTIN is not valid. Check for typing mistakes.'),
    ).toBeVisible();
    await page.getByLabel('GSTIN').fill('');
    await page.getByLabel('Account manager').selectOption({ label: `Vikram Singh ${run}` });
    await page.getByLabel('Address line 1').fill('12, MG Road');
    await page.getByLabel('City').fill('Pune');
    await page.getByLabel('State or UT').selectOption('Maharashtra');
    await page.getByLabel('PIN code').fill('411001');
    await page.getByRole('button', { name: 'Create client' }).click();

    await expect(page.getByRole('heading', { name: company })).toBeVisible();
    await expect(page.getByText(`Managed by Vikram Singh ${run}`)).toBeVisible();

    // Invite their HR admin.
    const hrEmail = `hr.${run}@zenith.test`;
    await page.getByRole('button', { name: 'Invite client user' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Full name').fill('Meera Iyer');
    await dialog.getByLabel('Work email').fill(hrEmail);
    await dialog.getByLabel(/Client admin/).check();
    await dialog.getByRole('button', { name: 'Send invite' }).click();
    await expect(page.getByText(`Invite sent to ${hrEmail}`)).toBeVisible();
    await expect(
      page.getByRole('row', { name: new RegExp(hrEmail) }).getByText('Invited'),
    ).toBeVisible();

    // The HR admin opens the emailed link (client portal), sets a password and enrols 2FA.
    const link = await waitForLink(hrEmail, '/accept-invite');
    expect(link.startsWith(`${URLS.client}/accept-invite?token=`)).toBe(true);
    const hrContext = await browser.newContext();
    const hr = await hrContext.newPage();
    await hr.goto(link);
    await expect(hr.getByRole('heading', { name: 'Welcome to TalentBridge' })).toBeVisible();
    await hr.getByLabel('New password').fill('Zenith-Hiring-2026');
    await hr.getByLabel('Confirm password').fill('Zenith-Hiring-2026');
    await hr.getByRole('button', { name: 'Create account' }).click();
    await hr.getByRole('button', { name: 'Enter a setup key instead' }).click();
    const secret = (await hr.locator('code').innerText()).replace(/\s/g, '');
    await hr.getByLabel('Code from your authenticator app').fill(totp(secret));
    await expect(
      hr.getByRole('heading', { name: /Good (morning|afternoon|evening), Meera/ }),
    ).toBeVisible();

    // She invites a hiring manager from her own Team page.
    await hr.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Team' }).click();
    await expect(hr.getByRole('heading', { name: 'Your team' })).toBeVisible();
    await hr.getByRole('button', { name: 'Invite team member' }).first().click();
    const teamDialog = hr.getByRole('dialog');
    await teamDialog.getByLabel('Full name').fill('Rahul Menon');
    await teamDialog.getByLabel('Work email').fill(`rahul.${run}@zenith.test`);
    await teamDialog.getByLabel(/Hiring manager/).check();
    await teamDialog.getByRole('button', { name: 'Send invite' }).click();
    await expect(hr.getByText(`Invite sent to rahul.${run}@zenith.test`)).toBeVisible();
    await expect(hr.getByRole('row', { name: /Rahul Menon/ })).toBeVisible();
    // Staff roles are never offered to a client team.
    await hr.getByRole('button', { name: 'Invite team member' }).first().click();
    await expect(hr.getByRole('dialog').getByText('Super admin')).toHaveCount(0);
    await hrContext.close();

    // Back in the admin view, the client now has two users.
    await page.reload();
    await expect(page.getByRole('row', { name: /Meera Iyer/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /Rahul Menon/ })).toBeVisible();
  });

  test('archiving a client asks for confirmation and shows the archived state', async ({
    page,
  }) => {
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
    await signInThroughUi(page, URLS.internal, admin);
    await page.goto(`${URLS.internal}/admin/orgs/new`);
    const company = `Old Client ${Date.now().toString(36)}`;
    await page.getByLabel('Display name').fill(company);
    await page.getByRole('button', { name: 'Create client' }).click();
    await expect(page.getByRole('heading', { name: company })).toBeVisible();

    await page.getByRole('button', { name: 'Status' }).click();
    await page.getByRole('menuitem', { name: 'Archive client' }).click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm.getByText(/signed out at once/)).toBeVisible();
    await confirm.getByRole('button', { name: 'Archive client' }).click();
    await expect(page.getByText('This client is archived')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Invite client user' })).toHaveCount(0);
  });

  test('account managers only see their own clients and cannot add new ones', async ({ page }) => {
    const kam = await createUser({ roleKey: 'account_manager', fullName: 'Kavya Reddy' });
    await signInThroughUi(page, URLS.internal, kam);
    await page.getByRole('link', { name: 'Admin' }).click();
    await expect(page.getByRole('heading', { name: 'Clients' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'New client' })).toHaveCount(0);
    await expect(page.getByText('No clients yet')).toBeVisible();
    // Users and Teams are not in their menu.
    await expect(
      page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Users' }),
    ).toHaveCount(0);
  });
});

test.describe('Staff users and teams', () => {
  test('admin invites a teammate, changes roles and deactivates someone', async ({ page }) => {
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
    const target = await createUser({
      roleKey: 'recruiter',
      fullName: `Leaver ${Date.now().toString(36)}`,
    });
    await signInThroughUi(page, URLS.internal, admin);
    await page.goto(`${URLS.internal}/admin/users`);

    const email = `newhire.${Date.now().toString(36)}@talentbridge.test`;
    await page.getByRole('button', { name: 'Invite teammate' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Send invite' }).click();
    await expect(dialog.getByText('Enter their name')).toBeVisible();
    await expect(dialog.getByText('Choose at least one role')).toBeVisible();
    await dialog.getByLabel('Full name').fill('Isha Kapoor');
    await dialog.getByLabel('Work email').fill(email);
    await dialog.getByLabel(/^Recruiter/).check();
    await dialog.getByRole('button', { name: 'Send invite' }).click();
    await expect(page.getByText(`Invite sent to ${email}`)).toBeVisible();

    await page.getByLabel('Search teammates').fill('Leaver');
    const row = page.getByRole('row', { name: new RegExp(target.email) });
    await row.getByRole('button', { name: /Actions for/ }).click();
    await page.getByRole('menuitem', { name: 'Change roles' }).click();
    await page
      .getByRole('dialog')
      .getByLabel(/^Screener/)
      .check();
    await page.getByRole('dialog').getByRole('button', { name: 'Save roles' }).click();
    await expect(row.getByText('Screener')).toBeVisible();

    await row.getByRole('button', { name: /Actions for/ }).click();
    await page.getByRole('menuitem', { name: 'Deactivate' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Deactivate' }).click();
    await expect(page.getByText(/was deactivated and signed out everywhere/)).toBeVisible();
    await expect(row.getByText('Deactivated')).toBeVisible();
  });

  test('admin creates a team with a lead and members', async ({ page }) => {
    const run = Date.now().toString(36);
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
    await createUser({ roleKey: 'team_lead', fullName: `Neha Lead ${run}` });
    await createUser({ roleKey: 'recruiter', fullName: `Rohan Recruiter ${run}` });
    await signInThroughUi(page, URLS.internal, admin);
    await page.goto(`${URLS.internal}/admin/teams`);

    await page.getByRole('button', { name: 'New team' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Team name').fill(`Tech North ${run}`);
    await dialog.getByLabel('Team lead').selectOption({ label: `Neha Lead ${run}` });
    await dialog.getByLabel(new RegExp(`Rohan Recruiter ${run}`)).check();
    await dialog.getByRole('button', { name: 'Create team' }).click();

    await expect(page.getByText(`Tech North ${run} was created`)).toBeVisible();
    const card = page.getByRole('listitem').filter({ hasText: `Tech North ${run}` });
    await expect(card.getByText(`Neha Lead ${run}`)).toBeVisible();
    await expect(card.getByText('1 member')).toBeVisible();
  });
});

test.describe('Master data and audit log', () => {
  test('admin adds, renames and deactivates a skill, then adds a city', async ({ page }) => {
    const run = Date.now().toString(36);
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
    await signInThroughUi(page, URLS.internal, admin);
    await page.goto(`${URLS.internal}/admin`);
    await page
      .getByRole('navigation', { name: 'Admin' })
      .getByRole('link', { name: 'Master data' })
      .click();
    await expect(page).toHaveURL(/\/admin\/masters\/skills$/);
    await expect(page.getByRole('link', { name: 'Skills' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // A duplicate is caught by the API and shown on the field.
    await page.getByRole('button', { name: 'Add skill' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name').fill('java');
    await dialog.getByRole('button', { name: 'Add skill' }).click();
    await expect(dialog.getByText('This name is already in the list')).toBeVisible();

    const skill = `Zig ${run}`;
    await dialog.getByLabel('Name').fill(skill);
    await dialog.getByLabel('Aliases (optional)').fill(`ziglang-${run}`);
    await dialog.getByLabel('Aliases (optional)').press('Enter');
    await expect(dialog.getByRole('button', { name: `Remove ziglang-${run}` })).toBeVisible();
    await dialog.getByRole('button', { name: 'Add skill' }).click();
    await expect(page.getByText(`${skill} was added`)).toBeVisible();

    // Aliases are searchable.
    await page.getByLabel('Search skills').fill(`ziglang-${run}`);
    const row = page.getByRole('row', { name: new RegExp(skill) });
    await expect(row).toBeVisible();

    await row.getByRole('button', { name: `Edit ${skill}` }).click();
    await page.getByRole('dialog').getByLabel('Name').fill(`${skill} lang`);
    await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText(`${skill} lang was saved`)).toBeVisible();

    const renamed = page.getByRole('row', { name: new RegExp(`${skill} lang`) });
    await renamed.getByRole('switch', { name: `${skill} lang active` }).click();
    await expect(page.getByText(`${skill} lang is inactive and hidden from pickers`)).toBeVisible();
    await page.getByLabel('Filter by status').selectOption('inactive');
    await expect(renamed.getByRole('switch')).not.toBeChecked();

    // Locations: a city goes under a state.
    await page.getByRole('link', { name: 'Locations' }).click();
    await expect(page).toHaveURL(/\/admin\/masters\/locations$/);
    await page.getByRole('button', { name: 'Add location' }).click();
    const cityDialog = page.getByRole('dialog');
    await cityDialog.getByLabel('Type').selectOption('city');
    await cityDialog.getByLabel('Name').fill(`Hinjewadi ${run}`);
    await cityDialog.getByRole('button', { name: 'Add location' }).click();
    await expect(cityDialog.getByText('Choose the state')).toBeVisible();
    await cityDialog.getByLabel('State', { exact: true }).selectOption({ label: 'Maharashtra' });
    await cityDialog.getByRole('button', { name: 'Add location' }).click();
    await expect(page.getByText(`Hinjewadi ${run} was added`)).toBeVisible();
    await page.getByLabel('Search locations').fill(`Hinjewadi ${run}`);
    await expect(
      page.getByRole('row', { name: new RegExp(`Hinjewadi ${run}`) }).getByText('Maharashtra'),
    ).toBeVisible();
  });

  test('admin finds a change in the audit log and sees before and after', async ({ page }) => {
    const run = Date.now().toString(36);
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
    await signInThroughUi(page, URLS.internal, admin);

    const csrf = (await page.context().cookies()).find((c) => c.name === 'rp_csrf')?.value ?? '';
    const headers = { 'x-csrf-token': csrf };
    const created = await (
      await page.request.post(`${URLS.api}/admin/masters/industries`, {
        headers,
        data: { name: `Space Tech ${run}` },
      })
    ).json();
    await page.request.patch(`${URLS.api}/admin/masters/industries/${created.id}`, {
      headers,
      data: { version: 1, name: `Spacetech ${run}` },
    });

    await page.goto(`${URLS.internal}/admin/audit-logs`);
    await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible();
    await page.getByLabel('Area').selectOption('masters');
    await page.getByLabel('Actor email').fill(admin.email);
    const entry = page.getByRole('row', { name: /masters\.master\.updated/ }).first();
    await entry.getByRole('button', { name: /masters\.master\.updated/ }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'masters.master.updated' })).toBeVisible();
    const nameRow = dialog.getByRole('row', { name: /^name/ });
    await expect(nameRow.getByText(`Space Tech ${run}`)).toBeVisible();
    await expect(nameRow.getByText(`Spacetech ${run}`)).toBeVisible();
    await expect(nameRow.getByText('Changed')).toBeVisible();
    await expect(dialog.getByText(/Aarav Mehta/)).toBeVisible();
  });
});
