import { newId } from '@recruit/contracts';
import { expect, type Page, test } from '@playwright/test';
import {
  createLiveJob,
  createUser,
  db,
  setCandidateMethods,
  signInThroughUi,
  URLS,
  waitForMail,
} from '../support/stack';

async function signUp(page: Page, email: string) {
  await page.goto(`${URLS.candidate}/login`);
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  const code = (await waitForMail(email)).slice(0, 6);
  await page.getByLabel('6-digit code').fill(code);
  await expect(page).toHaveURL(`${URLS.candidate}/account`);
}

/** A `datetime-local` value in IST, `days` from now at `hour`:00. */
function istInput(days: number, hour: number): string {
  const d = new Date(Date.now() + days * 86_400_000 + 5.5 * 3_600_000);
  return `${d.toISOString().slice(0, 10)}T${String(hour).padStart(2, '0')}:00`;
}

test.describe('Interviews', () => {
  test.beforeAll(async () => {
    await setCandidateMethods({ smsOtp: false, emailOtp: true });
  });

  test('the client offers times, the candidate picks one, the panel sends a scorecard', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kavya Nair' });
    const title = `QA Lead ${run}`;
    const job = await createLiveJob({
      title,
      clientName: `Orbit ${run}`,
      recruiterId: recruiter.id,
    });
    const { clientOrgId } = await db().job.findUniqueOrThrow({ where: { id: job.id } });
    const hr = await createUser({
      roleKey: 'client_admin',
      userType: 'client',
      orgId: clientOrgId,
      fullName: 'Amit Verma',
    });
    const panelist = await createUser({
      roleKey: 'interviewer',
      userType: 'client',
      orgId: clientOrgId,
      fullName: `Arjun Das ${run}`,
    });

    // ── A candidate whose profile the client has already shortlisted ──
    const candidate = await browser.newPage();
    const email = `neha.${run}@example.com`;
    await signUp(candidate, email);
    // The portal creates the profile on first visit.
    await expect
      .poll(() => db().candidate.count({ where: { user: { email } } }), { timeout: 15_000 })
      .toBe(1);
    const profile = await db().candidate.findFirstOrThrow({
      where: { user: { email } },
      select: { id: true, orgId: true },
    });
    const name = `Neha Iyer ${run}`;
    await db().candidate.update({ where: { id: profile.id }, data: { fullName: name } });
    const appId = newId();
    const consentId = newId();
    await db().$transaction([
      db().application.create({
        data: {
          id: appId,
          orgId: profile.orgId,
          jobId: job.id,
          candidateId: profile.id,
          clientOrgId,
          source: 'applied',
          stage: 'client_shortlisted',
          ownerRecruiterId: recruiter.id,
        },
      }),
      db().consent.create({
        data: {
          id: consentId,
          orgId: profile.orgId,
          candidateId: profile.id,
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
          orgId: profile.orgId,
          applicationId: appId,
          clientOrgId,
          jobId: job.id,
          candidateId: profile.id,
          submittedBy: recruiter.id,
          consentId,
          summary: 'Seven years leading QA for payments products.',
          keyPoints: ['Test automation'],
          clientStatus: 'shortlisted',
          decidedAt: new Date(),
        },
      }),
    ]);

    // ── Client: offer two times with an interviewer on the panel ──
    const client = await browser.newPage();
    await signInThroughUi(client, URLS.client, hr);
    await client.goto(`${URLS.client}/jobs/${job.id}/candidates`);
    await client.getByRole('button', { name: /^Shortlisted/ }).click();
    await client.getByRole('button', { name }).click();
    const dialog = client.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Schedule', exact: true }).click();
    const schedule = client.getByRole('dialog', { name: 'Schedule an interview' });
    await schedule.getByLabel('Round', { exact: true }).fill('Technical round');
    await schedule.getByLabel('Slot 1 start').fill(istInput(2, 11));
    await schedule.getByRole('button', { name: 'Offer another time' }).click();
    await schedule.getByLabel('Slot 2 start').fill(istInput(3, 15));
    await schedule.getByLabel('Meeting link (optional)').fill('https://meet.example.com/qa-lead');
    await schedule.getByText(`Arjun Das ${run}`).click();
    await schedule.getByRole('button', { name: 'Offer times' }).click();
    await expect(client.getByText('Times offered to the candidate')).toBeVisible();
    await expect(dialog.getByText('Slots proposed')).toBeVisible();

    // ── Candidate: pick the second time and add it to the calendar ──
    await candidate.goto(`${URLS.candidate}/account/applications`);
    await expect(candidate.getByText('Action needed: pick an interview time')).toBeVisible();
    await candidate.getByRole('radio').nth(1).check();
    await candidate.getByRole('button', { name: 'Confirm this time' }).click();
    await expect(candidate.getByText('Interview time confirmed')).toBeVisible();
    await expect(candidate.getByText('Interview scheduled').first()).toBeVisible();
    await expect(candidate.getByRole('link', { name: 'Join the meeting' })).toBeVisible();
    const download = candidate.waitForEvent('download');
    await candidate.getByRole('button', { name: 'Add to calendar' }).click();
    expect((await download).suggestedFilename()).toBe('interview.ics');

    // ── Interviewer: sees the round; the scorecard opens once it has started ──
    const panel = await browser.newPage();
    await signInThroughUi(panel, URLS.client, panelist);
    await panel.getByRole('link', { name: 'Interviews' }).first().click();
    await panel.getByRole('link', { name: new RegExp(name) }).click();
    await expect(
      panel.getByText('The scorecard opens once the interview has started.'),
    ).toBeVisible();

    await db().interview.updateMany({
      where: { applicationId: appId },
      data: {
        scheduledStart: new Date(Date.now() - 3_600_000),
        scheduledEnd: new Date(Date.now() - 1_800_000),
      },
    });
    await panel.reload();
    await panel
      .getByRole('radiogroup', { name: 'Overall rating' })
      .getByLabel('4 of 5')
      .check({ force: true });
    await panel.getByRole('button', { name: 'Strong yes' }).click();
    await panel.getByLabel('Comments').fill('Clear thinking on test strategy.');
    await panel.getByRole('button', { name: 'Send scorecard' }).click();
    await expect(panel.getByText('Scorecard sent')).toBeVisible();
    await expect(panel.getByText('Completed').first()).toBeVisible();

    // ── Recruiter: the scorecard shows in the pipeline drawer ──
    const team = await browser.newPage();
    await signInThroughUi(team, URLS.internal, recruiter);
    await team.goto(`${URLS.internal}/jobs/${job.id}/pipeline?open=${appId}`);
    await expect(team.getByText('Round 1: Technical round', { exact: true })).toBeVisible();
    await expect(team.getByText('Clear thinking on test strategy.')).toBeVisible();
  });
});
