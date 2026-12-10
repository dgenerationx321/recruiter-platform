import { newId } from '@recruit/contracts';
import { expect, test } from '@playwright/test';
import { createLiveJob, createUser, db, signInThroughUi, URLS } from '../support/stack';

test.describe('Client compare and bulk actions', () => {
  test('a hiring manager compares two profiles and puts three on hold at once', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kavya Nair' });
    const job = await createLiveJob({
      title: `Data Engineer ${run}`,
      clientName: `Lumen ${run}`,
      recruiterId: recruiter.id,
    });
    const { clientOrgId, orgId } = await db().job.findUniqueOrThrow({ where: { id: job.id } });
    const hr = await createUser({
      roleKey: 'client_admin',
      userType: 'client',
      orgId: clientOrgId,
      fullName: 'Amit Verma',
    });

    const people = [
      { name: `Ravi Kumar ${run}`, exp: 48, notice: 30, summary: 'Builds Spark pipelines.' },
      { name: `Sara Khan ${run}`, exp: 72, notice: 60, summary: 'Leads a lakehouse team.' },
      { name: `Dev Patel ${run}`, exp: 36, notice: 15, summary: 'Streams events with Kafka.' },
    ];
    for (const p of people) {
      const candidateId = newId();
      const appId = newId();
      const consentId = newId();
      await db().$transaction([
        db().candidate.create({
          data: {
            id: candidateId,
            orgId,
            fullName: p.name,
            totalExpMonths: p.exp,
            noticeDays: p.notice,
            source: 'manual',
          },
        }),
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
            summary: p.summary,
            keyPoints: ['Data platforms'],
          },
        }),
      ]);
    }

    await signInThroughUi(page, URLS.client, hr);
    await page.goto(`${URLS.client}/jobs/${job.id}/candidates`);
    await expect(page.getByRole('button', { name: people[0]!.name })).toBeVisible();

    // ── Compare two side by side ──
    await page.getByRole('checkbox', { name: `Pick ${people[0]!.name}` }).click();
    await page.getByRole('checkbox', { name: `Pick ${people[1]!.name}` }).click();
    const bar = page.getByRole('region', { name: 'Picked candidates' });
    await expect(bar.getByText('2 picked')).toBeVisible();
    await bar.getByRole('button', { name: 'Compare' }).click();
    const compare = page.getByRole('dialog', { name: 'Compare candidates' });
    await expect(
      compare.getByRole('columnheader', { name: new RegExp(people[0]!.name) }),
    ).toBeVisible();
    await expect(
      compare.getByRole('columnheader', { name: new RegExp(people[1]!.name) }),
    ).toBeVisible();
    await expect(compare.getByText('Leads a lakehouse team.')).toBeVisible();
    await expect(compare.getByRole('rowheader', { name: 'Notice' })).toBeVisible();
    await page.keyboard.press('Escape');

    // ── Put all three on hold in one go ──
    await page.getByRole('checkbox', { name: `Pick ${people[2]!.name}` }).click();
    await expect(bar.getByText('3 picked')).toBeVisible();
    await bar.getByRole('button', { name: 'Hold' }).click();
    await expect(page.getByText('3 marked on hold')).toBeVisible();
    await expect(bar).toBeHidden();
    await page.getByRole('button', { name: /^On hold/ }).click();
    for (const p of people) {
      await expect(page.getByRole('button', { name: p.name })).toBeVisible();
    }
    await expect
      .poll(() => db().submission.count({ where: { jobId: job.id, clientStatus: 'on_hold' } }))
      .toBe(3);
  });
});
