import { newId } from '@recruit/contracts';
import { expect, test } from '@playwright/test';
import {
  createLiveJob,
  createUser,
  db,
  signInThroughUi,
  URLS,
  waitForMail,
} from '../support/stack';

test.describe('Communications', () => {
  test('an admin writes a template and a recruiter sends it from the pipeline', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const run = Date.now().toString(36);
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kavya Nair' });
    const job = await createLiveJob({
      title: `Support Lead ${run}`,
      clientName: `Nimbus ${run}`,
      recruiterId: recruiter.id,
    });
    const { clientOrgId, orgId } = await db().job.findUniqueOrThrow({ where: { id: job.id } });
    const email = `meera.${run}@example.com`;
    const candidateId = newId();
    await db().candidate.create({
      data: { id: candidateId, orgId, source: 'manual', fullName: `Meera Shah ${run}`, email },
    });
    const appId = newId();
    await db().application.create({
      data: {
        id: appId,
        orgId,
        jobId: job.id,
        candidateId,
        clientOrgId,
        source: 'sourced',
      },
    });

    // ── Admin: a template with placeholders ──
    const back = await browser.newPage();
    await signInThroughUi(back, URLS.internal, admin);
    await back.goto(`${URLS.internal}/admin/templates`);
    await back.getByRole('button', { name: 'New template' }).click();
    const form = back.getByRole('dialog', { name: 'New template' });
    await form.getByLabel('Name').fill(`Interest check ${run}`);
    await form.getByLabel('Subject').fill('About the {{job_title}} role');
    await form
      .getByLabel('Message')
      .fill('Hi {{first_name}},\n\nAre you open to a quick call?\n\n');
    await form.getByRole('button', { name: '{{recruiter_name}}' }).click();
    await form.getByRole('button', { name: 'Save template' }).click();
    await expect(back.getByText('Template saved')).toBeVisible();
    await expect(back.getByText(`Interest check ${run}`)).toBeVisible();

    // ── Recruiter: send it from the drawer ──
    const team = await browser.newPage();
    await signInThroughUi(team, URLS.internal, recruiter);
    await team.goto(`${URLS.internal}/jobs/${job.id}/pipeline?open=${appId}`);
    await team.getByRole('button', { name: 'Send message' }).click();
    const send = team.getByRole('dialog', { name: 'Send a message' });
    await send.getByRole('button', { name: `Interest check ${run}` }).click();
    await expect(send.getByText('About the {{job_title}} role')).toBeVisible();
    await send.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(team.getByText('Message sent')).toBeVisible();

    // The log shows the filled-in text; the email arrives.
    await expect(team.getByText(`About the Support Lead ${run} role`)).toBeVisible();
    expect(await waitForMail(email)).toBe(`About the Support Lead ${run} role`);
  });
});
