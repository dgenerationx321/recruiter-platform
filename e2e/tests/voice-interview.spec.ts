import { newId } from '@recruit/contracts';
import { SecretBox } from '@recruit/server-core';
import { expect, test } from '@playwright/test';
import { createLiveJob, createUser, db, signInThroughUi, URLS } from '../support/stack';

/** A tiny file with a WebM header: enough for the type check; nobody plays it here. */
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(256, 7)]);

test.describe('Voice interview', () => {
  test('a recruiter sends questions, the candidate records answers, the recruiter reviews', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kabir Shah' });
    const job = await createLiveJob({
      title: `Sales Lead ${run}`,
      clientName: `Teal Bank ${run}`,
      recruiterId: recruiter.id,
    });
    const { clientOrgId, orgId } = await db().job.findUniqueOrThrow({ where: { id: job.id } });
    const candidateId = newId();
    await db().candidate.create({
      data: {
        id: candidateId,
        orgId,
        source: 'manual',
        fullName: 'Rohit Menon',
        email: `rohit.${run}@example.com`,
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
    await team.getByRole('button', { name: 'Send a voice interview' }).click();
    // Keep two of the suggested questions.
    await team.getByRole('button', { name: 'Remove question 3' }).click();
    await team.getByRole('button', { name: 'Send link' }).click();
    await expect(team.getByText('Voice interview sent')).toBeVisible();

    const row = await db().voiceInterview.findFirstOrThrow({ where: { applicationId: appId } });
    const token = new SecretBox(process.env.APP_ENCRYPTION_KEY as string).decrypt(row.tokenEnc);
    const candidate = await browser.newPage();
    await candidate.goto(`${URLS.candidate}/voice/${token}`);
    await expect(candidate.getByRole('heading', { name: /Hi Rohit/ })).toBeVisible();
    const send = candidate.getByRole('button', { name: 'Send my answers' });
    await expect(send).toBeDisabled();
    for (const no of [1, 2]) {
      await candidate.getByLabel(`Upload a recording for question ${no}`).setInputFiles({
        name: `answer-${no}.webm`,
        mimeType: 'audio/webm',
        buffer: WEBM,
      });
      await expect(candidate.getByText('Recorded').nth(no - 1)).toBeVisible();
    }
    await send.click();
    await expect(
      candidate.getByText('Thank you, your answers are with the recruiter'),
    ).toBeVisible();

    // No speech service in CI: the recordings stay for listening, with notes not scored by AI.
    await team.reload();
    await expect(team.getByText('(not scored by AI)')).toBeVisible({ timeout: 30_000 });
    await expect(
      team.getByText('No transcript: speech-to-text is not set up on this site.').first(),
    ).toBeVisible();
    await expect(team.getByRole('button', { name: 'Listen' }).first()).toBeEnabled();
  });
});
