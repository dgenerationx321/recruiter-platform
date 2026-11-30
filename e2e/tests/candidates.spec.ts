import { expect, type Page, test } from '@playwright/test';
import ExcelJS from 'exceljs';
import { textPdf } from '../support/pdf';
import { createUser, signInThroughUi, URLS } from '../support/stack';

async function pick(page: Page, label: string | RegExp, text: string, option = text) {
  await page.getByRole('combobox', { name: label }).fill(text);
  await page
    .getByRole('option', { name: new RegExp(`^${option}`) })
    .first()
    .click();
}

async function sheet(rows: (string | number | null)[][]): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  const ws = book.addWorksheet('Candidates');
  for (const row of rows) ws.addRow(row);
  return Buffer.from(await book.xlsx.writeBuffer());
}

test.describe('Candidates', () => {
  test('a recruiter adds a candidate, reads their resume, finds them and imports a sheet', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Rohan Iyer' });
    const name = `Ishaan Verma ${run}`;
    const email = `ishaan.${run}@example.com`;

    await signInThroughUi(page, URLS.internal, recruiter);
    await page.getByRole('navigation').getByRole('link', { name: 'Candidates' }).first().click();
    await expect(page.getByRole('heading', { name: 'Candidates', level: 1 })).toBeVisible();

    // ── Add by hand: problems show next to the fields ──
    await page.getByRole('link', { name: 'Add candidate' }).click();
    await page.getByRole('button', { name: 'Add candidate' }).click();
    await expect(page.getByText('Some details need attention')).toBeVisible();
    await expect(page.getByText('Enter an email address or a mobile number')).toBeVisible();

    await page.getByLabel('Full name').fill(name);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Current title').fill('Data Engineer');
    await page.getByLabel('Total experience (years)').fill('4');
    await pick(page, 'Add a skill', 'Python');
    await page.getByRole('button', { name: 'Add candidate' }).click();

    await expect(page.getByRole('heading', { name })).toBeVisible();
    // Contacts are masked until revealed, and the reveal is a deliberate action.
    await expect(page.getByText(email)).toHaveCount(0);
    await page.getByRole('button', { name: 'Reveal contact' }).click();
    await expect(page.getByRole('link', { name: email })).toBeVisible();
    const profileUrl = page.url();

    // ── Resume: uploaded, read by the worker, fills empty fields ──
    await page.locator('input[type="file"]').setInputFiles({
      name: 'ishaan-cv.pdf',
      mimeType: 'application/pdf',
      buffer: textPdf([
        name.toUpperCase(),
        `${email} | Pune`,
        'Summary',
        '4 years of professional experience building Spark pipelines.',
        'Skills: Python, Spark, Kafka',
      ]),
    });
    await expect(page.getByText('ishaan-cv.pdf')).toBeVisible();
    await expect(page.getByText('Read', { exact: true })).toBeVisible({ timeout: 30_000 });

    // ── The same email cannot be added twice; the existing profile is offered ──
    await page.goto(`${URLS.internal}/candidates/new`);
    await page.getByLabel('Full name').fill('Someone Else');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Add candidate' }).click();
    await expect(page.getByText('A candidate with this email already exists')).toBeVisible();
    await page.getByRole('link', { name: 'Open that profile' }).click();
    await expect(page).toHaveURL(profileUrl);

    // ── Search finds them once the index has caught up ──
    await page.goto(`${URLS.internal}/candidates`);
    const keywords = page.getByRole('searchbox', { name: 'Keywords' });
    await expect(async () => {
      await keywords.fill(`"${name}"`);
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await expect(page.getByRole('link', { name })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByText('1 candidate', { exact: true })).toBeVisible();

    // ── Bulk import from the Excel template ──
    await page.getByRole('link', { name: 'Import' }).click();
    await expect(page.getByRole('heading', { name: 'Import candidates' })).toBeVisible();
    await page.locator('#import-file').setInputFiles({
      name: `batch-${run}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await sheet([
        ['Full name *', 'Email', 'Experience (years)', 'Skills'],
        [`Tara Joshi ${run}`, `tara.${run}@example.com`, 3, 'Java'],
        ['Duplicate Ishaan', email, null, null],
        ['Nobody', null, null, null],
      ]),
    });
    await expect(page.getByRole('heading', { name: `batch-${run}.xlsx` })).toBeVisible();
    await expect(page.getByText('Done', { exact: true })).toBeVisible({ timeout: 30_000 });
    const report = page.getByRole('table', { name: 'Import report' });
    await expect(report.getByRole('link', { name: `Tara Joshi ${run}` })).toBeVisible();
    await page.getByRole('button', { name: /^Duplicates/ }).click();
    await expect(report.getByText('Already in the database as')).toBeVisible();
    await page.getByRole('button', { name: /^Problems/ }).click();
    await expect(report.getByText('Needs an email or a phone')).toBeVisible();
  });
});
