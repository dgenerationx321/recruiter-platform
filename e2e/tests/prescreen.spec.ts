import { newId } from '@recruit/contracts';
import { SecretBox } from '@recruit/server-core';
import { expect, test } from '@playwright/test';
import { createLiveJob, createUser, db, signInThroughUi, URLS } from '../support/stack';

test.describe('Pre-screen chat', () => {
  test('a recruiter sends the chat, the candidate answers, and the recruiter reads it', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kabir Shah' });
    const job = await createLiveJob({
      title: `Risk Analyst ${run}`,
      clientName: `Teal Bank ${run}`,
      recruiterId: recruiter.id,
    });
    // The helper adds a default question; this test uses its own set.
    await db().jobScreeningQuestion.deleteMany({ where: { jobId: job.id } });
    await db().jobScreeningQuestion.createMany({
      data: [
        {
          jobId: job.id,
          position: 0,
          prompt: 'Can you join within 30 days?',
          type: 'yes_no',
          isKnockout: true,
          expectedAnswer: 'yes',
        },
        {
          jobId: job.id,
          position: 1,
          prompt: 'Years in risk?',
          type: 'number',
          isKnockout: true,
          expectedAnswer: '2',
        },
        { jobId: job.id, position: 2, prompt: 'Anything else?', type: 'text', isRequired: false },
      ],
    });
    const { clientOrgId, orgId } = await db().job.findUniqueOrThrow({ where: { id: job.id } });
    const candidateId = newId();
    await db().candidate.create({
      data: {
        id: candidateId,
        orgId,
        source: 'manual',
        fullName: 'Nisha Pillai',
        email: `nisha.${run}@example.com`,
      },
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
        stage: 'new',
        ownerRecruiterId: recruiter.id,
      },
    });

    const team = await browser.newPage();
    await signInThroughUi(team, URLS.internal, recruiter);
    await team.goto(`${URLS.internal}/jobs/${job.id}/pipeline?open=${appId}`);
    await team.getByRole('button', { name: 'Send pre-screen' }).click();
    await expect(team.getByText('Sent, not started')).toBeVisible();

    const row = await db().preScreen.findFirstOrThrow({ where: { applicationId: appId } });
    const token = new SecretBox(process.env.APP_ENCRYPTION_KEY as string).decrypt(row.tokenEnc);
    const candidate = await browser.newPage();
    await candidate.goto(`${URLS.candidate}/prescreen/${token}`);
    await expect(candidate.getByText('Hi Nisha!')).toBeVisible();
    await candidate.getByRole('button', { name: 'Yes', exact: true }).click();
    await candidate.getByRole('textbox', { name: 'Your answer' }).fill('three');
    await candidate.getByRole('button', { name: 'Send answer' }).click();
    await expect(candidate.getByRole('alert').filter({ hasText: 'Enter a number' })).toBeVisible();
    await candidate.getByRole('textbox', { name: 'Your answer' }).fill('4');
    await candidate.getByRole('button', { name: 'Send answer' }).click();
    await candidate.getByRole('button', { name: 'Skip' }).click();
    await expect(candidate.getByText('Done. You can close this page.')).toBeVisible();
    await expect(candidate.getByText('3 of 3 answered')).toBeVisible();

    await team.reload();
    await expect(team.getByText('Completed', { exact: true })).toBeVisible();
    await expect(team.getByText(/Worth a call|Needs a closer look/)).toBeVisible({
      timeout: 30_000,
    });
    await team.getByRole('button', { name: 'Show the chat' }).click();
    await expect(team.getByText('Candidate: Skipped')).toBeVisible();
  });
});
