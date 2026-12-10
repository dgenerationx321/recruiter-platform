import { expect, test } from '@playwright/test';
import { createUser, signInThroughUi, URLS } from '../support/stack';

test.describe('Job board content', () => {
  test('an admin changes the home page and publishes a page in the footer', async ({ browser }) => {
    test.setTimeout(240_000);
    const run = Date.now().toString(36);
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Nisha Rao' });
    const headline = `Hiring for 200 companies ${run}`;
    const bannerTitle = `Festive hiring drive ${run}`;
    const slug = `about-${run}`;

    const page = await browser.newPage();
    await signInThroughUi(page, URLS.internal, admin);
    await page.goto(`${URLS.internal}/admin/site`);
    await page.getByLabel('Headline').fill(headline);
    await page.getByRole('button', { name: 'Add banner' }).click();
    await page.getByLabel('Title').fill(bannerTitle);
    await page.getByLabel('Button text (optional)').fill('See jobs');
    await page.getByLabel('Button link').fill('javascript:alert(1)');
    await page.getByRole('button', { name: 'Save home page' }).click();
    await expect(page.getByText('Use a path such as /jobs, or an https:// address')).toBeVisible();
    await page.getByLabel('Button link').fill('/jobs?q=retail');
    await page.getByRole('button', { name: 'Save home page' }).click();
    await expect(page.getByText('Home page saved')).toBeVisible();

    await page.getByRole('link', { name: 'Site pages' }).click();
    await page.getByRole('link', { name: 'New page' }).click();
    await page.getByLabel('Title').fill(`About TalentBridge ${run}`);
    await page.getByLabel('Address').fill(slug);
    await page.getByRole('textbox', { name: 'Content' }).fill('We place people in good jobs.');
    await page.getByRole('switch', { name: 'Published' }).click();
    await page.getByRole('switch', { name: 'Link in footer' }).click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Page saved and live')).toBeVisible();

    // The public page is new, so it is not cached yet.
    const site = await browser.newPage();
    await site.goto(`${URLS.candidate}/p/${slug}`);
    await expect(site.getByRole('heading', { name: `About TalentBridge ${run}` })).toBeVisible();
    await expect(site.getByText('We place people in good jobs.')).toBeVisible();

    // The home page refreshes its content at most once a minute.
    await expect(async () => {
      await site.goto(URLS.candidate);
      await expect(site.getByRole('heading', { level: 1 })).toHaveText(headline, {
        timeout: 1_000,
      });
    }).toPass({ timeout: 150_000, intervals: [5_000] });
    await expect(site.getByRole('heading', { name: bannerTitle })).toBeVisible();
    await expect(site.getByRole('link', { name: 'See jobs' })).toHaveAttribute(
      'href',
      '/jobs?q=retail',
    );
    await expect(
      site.getByRole('contentinfo').getByRole('link', { name: `About TalentBridge ${run}` }),
    ).toBeVisible();
  });
});
