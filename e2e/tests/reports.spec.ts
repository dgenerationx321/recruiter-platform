import { expect, test } from '@playwright/test';
import { createClient, createUser, signInThroughUi, URLS } from '../support/stack';

test.describe('Reports and dashboards', () => {
  test('the admin sees reports; the recruiter and the client see their homes', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const run = Date.now().toString(36);
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kavya Nair' });
    const clientOrgId = await createClient(`Lumen ${run}`);
    const hr = await createUser({
      roleKey: 'client_admin',
      userType: 'client',
      orgId: clientOrgId,
      fullName: 'Amit Verma',
    });

    const back = await browser.newPage();
    await signInThroughUi(back, URLS.internal, admin);
    await back.getByRole('link', { name: 'Reports' }).first().click();
    await expect(back.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible();
    for (const panel of [
      'Recruitment funnel',
      'SLA breaches',
      'Recruiter productivity',
      'Open jobs by age',
    ]) {
      await expect(back.getByRole('heading', { name: panel })).toBeVisible();
    }
    await back.getByRole('button', { name: '7 days' }).click();
    await expect(back.getByRole('button', { name: '7 days' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const team = await browser.newPage();
    await signInThroughUi(team, URLS.internal, recruiter);
    await expect(team.getByText('Tasks today')).toBeVisible();
    await expect(team.getByText('Submitted this week')).toBeVisible();

    const client = await browser.newPage();
    await signInThroughUi(client, URLS.client, hr);
    await expect(client.getByText('Profiles awaiting review')).toBeVisible();
    await expect(client.getByRole('heading', { name: 'Your hiring funnel' })).toBeVisible();
  });
});
