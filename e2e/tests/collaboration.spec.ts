import { newId } from '@recruit/contracts';
import { expect, test } from '@playwright/test';
import { createLiveJob, createUser, db, signInThroughUi, URLS } from '../support/stack';

test.describe('Tasks and comments', () => {
  test('a recruiter keeps a task and talks to the client in a shared thread', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kavya Nair' });
    const job = await createLiveJob({
      title: `Java Lead ${run}`,
      clientName: `Helix ${run}`,
      recruiterId: recruiter.id,
    });
    const { clientOrgId, orgId } = await db().job.findUniqueOrThrow({ where: { id: job.id } });
    const hr = await createUser({
      roleKey: 'client_admin',
      userType: 'client',
      orgId: clientOrgId,
      fullName: 'Amit Verma',
    });
    const name = `Asha Rao ${run}`;
    const candidateId = newId();
    await db().candidate.create({
      data: { id: candidateId, orgId, source: 'manual', fullName: name },
    });
    const appId = newId();
    const consentId = newId();
    await db().$transaction([
      db().application.create({
        data: {
          id: appId,
          orgId,
          jobId: job.id,
          candidateId,
          clientOrgId,
          source: 'sourced',
          stage: 'submitted',
          ownerRecruiterId: recruiter.id,
        },
      }),
      db().consent.create({
        data: {
          id: consentId,
          orgId,
          candidateId,
          applicationId: appId,
          clientOrgId,
          jobId: job.id,
          status: 'accepted',
          noticeVersion: 'share-with-client@1',
          requestedBy: recruiter.id,
        },
      }),
      db().submission.create({
        data: {
          id: newId(),
          orgId,
          applicationId: appId,
          clientOrgId,
          jobId: job.id,
          candidateId,
          submittedBy: recruiter.id,
          consentId,
          summary: 'Eight years of Java and team leadership.',
          keyPoints: ['Java'],
        },
      }),
    ]);

    // ── Recruiter: a task, then done ──
    const team = await browser.newPage();
    await signInThroughUi(team, URLS.internal, recruiter);
    await team.goto(`${URLS.internal}/tasks`);
    await team.getByRole('button', { name: 'New task' }).click();
    const dialog = team.getByRole('dialog', { name: 'New task' });
    await dialog.getByLabel('Task', { exact: true }).fill(`Call Helix about budget ${run}`);
    await dialog.getByRole('button', { name: 'Add task' }).click();
    await expect(team.getByText(`Call Helix about budget ${run}`)).toBeVisible();
    await team.getByRole('checkbox', { name: `Mark done: Call Helix about budget ${run}` }).click();
    await expect(team.getByText('Done', { exact: true }).first()).toBeVisible();
    await team.getByRole('tab', { name: 'Done' }).click();
    await expect(team.getByText(`Call Helix about budget ${run}`)).toBeVisible();

    // ── Recruiter: a comment shared with the client ──
    await team.goto(`${URLS.internal}/jobs/${job.id}/pipeline?open=${appId}`);
    const notes = team
      .getByRole('region', { name: 'Notes and comments' })
      .or(
        team.locator('section', { has: team.getByRole('heading', { name: 'Notes and comments' }) }),
      );
    await notes.getByLabel('Comment', { exact: true }).fill('Asha can start in 30 days.');
    await notes.getByText('Share with client').click();
    await notes.getByRole('button', { name: 'Post to client' }).click();
    await expect(notes.getByText('Shared with client')).toBeVisible();

    // ── Client: sees it on the candidate and replies ──
    const client = await browser.newPage();
    await signInThroughUi(client, URLS.client, hr);
    await client.goto(`${URLS.client}/jobs/${job.id}/candidates`);
    await client.getByRole('button', { name }).click();
    const profile = client.getByRole('dialog');
    await expect(profile.getByText('Asha can start in 30 days.')).toBeVisible();
    await profile.getByLabel('Comment', { exact: true }).fill('Great, please book a call.');
    await profile.getByRole('button', { name: 'Post', exact: true }).click();
    await expect(profile.getByText('Great, please book a call.')).toBeVisible();
  });
});
