import { expect, test } from '@playwright/test';
import { createLiveJob, URLS } from '../support/stack';

test.describe('Job board', () => {
  test('anyone can search jobs, open one and see its structured data', async ({ page }) => {
    test.setTimeout(90_000);
    const run = Date.now().toString(36);
    const title = `Platform Engineer ${run}`;
    const job = await createLiveJob({ title, clientName: `Orbit Labs ${run}` });
    const secret = await createLiveJob({
      title: `Confidential Analyst ${run}`,
      clientName: `Hidden Bank ${run}`,
      visibility: 'confidential',
      skillSlug: 'python',
      city: 'Bengaluru',
    });

    // ── Search: the worker indexes the new jobs within a few seconds ──
    await page.goto(`${URLS.candidate}/`);
    await page.getByRole('searchbox', { name: 'Job title, skill or company' }).fill(run);
    await page.getByRole('searchbox', { name: 'Job title, skill or company' }).press('Enter');
    await expect(page).toHaveURL(`${URLS.candidate}/jobs?q=${run}&location=`);
    await expect(async () => {
      await page.reload();
      await expect(page.getByRole('link', { name: title })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 45_000 });
    await expect(page.getByRole('heading', { name: `${run} jobs`, level: 1 })).toBeVisible();
    await expect(page.getByText(`Orbit Labs ${run}`)).toBeVisible();
    // A confidential job never shows its client.
    await expect(page.getByText('Confidential company')).toBeVisible();
    await expect(page.getByText(`Hidden Bank ${run}`)).toHaveCount(0);

    // ── Filters narrow the search, as a shareable URL ──
    const filters = page.getByRole('complementary', { name: 'Filters' });
    await filters.getByLabel('Your experience').selectOption('1');
    await filters.getByRole('button', { name: 'Show jobs' }).click();
    await expect(page).toHaveURL(/exp=1/);
    await expect(page.getByText('No jobs match this search')).toBeVisible();
    await page.goto(`${URLS.candidate}/jobs?q=${run}&location=karnataka`);
    await expect(page.getByRole('link', { name: `Confidential Analyst ${run}` })).toBeVisible();
    await expect(page.getByRole('link', { name: title })).toHaveCount(0);

    // ── Detail page with Google Jobs data ──
    await page.goto(`${URLS.candidate}/jobs?q=${run}`);
    await page.getByRole('link', { name: title }).click();
    await expect(page).toHaveURL(`${URLS.candidate}/jobs/${job.slug}`);
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(page.getByText('₹12–24 LPA').first()).toBeVisible();
    await expect(page.getByText('Can you join within 30 days?')).toBeVisible();
    const ld = JSON.parse(
      (await page.locator('script[type="application/ld+json"]').textContent()) ?? '{}',
    ) as Record<string, unknown>;
    expect(ld).toMatchObject({
      '@type': 'JobPosting',
      title,
      hiringOrganization: { name: `Orbit Labs ${run}` },
      employmentType: 'FULL_TIME',
    });

    const secretLd = await (await page.request.get(`${URLS.candidate}/jobs/${secret.slug}`)).text();
    expect(secretLd).not.toContain(`Hidden Bank ${run}`);

    // ── Applying needs a profile ──
    await page.getByRole('link', { name: 'Apply now' }).first().click();
    await expect(page).toHaveURL(/\/login\?next=/);

    // ── Gone jobs say so; the sitemap lists live ones ──
    const missing = await page.goto(`${URLS.candidate}/jobs/no-such-job-${run}`);
    expect(missing?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'This job is no longer open' })).toBeVisible();
    const sitemap = await (await page.request.get(`${URLS.candidate}/sitemap.xml`)).text();
    expect(sitemap).toContain('/jobs</loc>');
  });
});
