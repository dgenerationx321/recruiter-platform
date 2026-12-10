import { financialYear, istToday, newId } from '@recruit/contracts';
import { expect, test } from '@playwright/test';
import { createUser, db, signInThroughUi, URLS } from '../support/stack';

test.describe('Invoices', () => {
  test('finance issues a placement invoice, records payment, and the client sees it', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const run = Date.now().toString(36);
    const clientOrgId = newId();
    await db().organization.create({
      data: {
        id: clientOrgId,
        type: 'client',
        name: `Orbit ${run}`,
        legalName: `Orbit ${run} Private Limited`,
        billingAddress: {
          line1: '9 Park Street',
          city: 'Kolkata',
          state: 'West Bengal',
          pincode: '700016',
        },
      },
    });
    await db().setting.upsert({
      where: { scope_key: { scope: 'platform', key: 'billing.profile' } },
      create: {
        scope: 'platform',
        key: 'billing.profile',
        value: {
          legalName: 'TalentBridge Private Limited',
          gstin: '29AAPFU0939F1ZR',
          pan: null,
          address: {
            line1: '2 Residency Road',
            city: 'Bengaluru',
            state: 'Karnataka',
            pincode: '560025',
          },
          invoicePrefix: 'TB',
          bankDetails: null,
        },
      },
      update: {},
    });
    const platform = await db().organization.findFirstOrThrow({ where: { type: 'platform' } });
    const finance = await createUser({ roleKey: 'finance', fullName: 'Ritu Shah' });
    const invoiceId = newId();
    await db().invoice.create({
      data: {
        id: invoiceId,
        orgId: platform.id,
        clientOrgId,
        kind: 'placement',
        supplierState: 'Karnataka',
        placeOfSupply: 'West Bengal',
        subtotalPaise: BigInt(1_00_000_00),
        cgstPaise: 0n,
        sgstPaise: 0n,
        igstPaise: BigInt(18_000_00),
        totalPaise: BigInt(1_18_000_00),
        placement: { candidateName: 'Asha Rao', jobTitle: 'Data Analyst', joinedOn: istToday() },
        createdBy: finance.id,
        items: {
          create: [
            {
              position: 0,
              description: 'Recruitment services: Asha Rao as Data Analyst',
              sac: '998512',
              amountPaise: BigInt(1_00_000_00),
            },
          ],
        },
      },
    });

    const page = await browser.newPage();
    await signInThroughUi(page, URLS.internal, finance);
    await page.goto(`${URLS.internal}/admin/invoices`);
    await expect(page.getByRole('heading', { name: 'Invoices', exact: true })).toBeVisible();
    await expect(page.getByText('Outstanding by age')).toBeVisible();
    await page.goto(`${URLS.internal}/admin/invoices/${invoiceId}`);
    await expect(page.getByText('Draft, not yet numbered')).toBeVisible();
    await page.getByRole('button', { name: 'Issue invoice' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Issue invoice' }).click();
    const number = new RegExp(`TB/${financialYear(istToday())}/\\d{4}`);
    await expect(page.getByRole('heading', { level: 1, name: number })).toBeVisible();
    await expect(page.getByText('IGST 18%')).toBeVisible();
    await expect(page.getByText('₹1,18,000.00').first()).toBeVisible();

    await page.getByRole('button', { name: 'Record payment' }).click();
    const pay = page.getByRole('dialog');
    await pay.getByLabel('Reference (optional)').fill('UTR998');
    await pay.getByRole('button', { name: 'Record payment' }).click();
    await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('UTR998')).toBeVisible();
    const issuedNo = await page.getByRole('heading', { level: 1 }).textContent();

    const clientUser = await createUser({
      roleKey: 'client_admin',
      userType: 'client',
      orgId: clientOrgId,
    });
    const client = await browser.newPage();
    await signInThroughUi(client, URLS.client, clientUser);
    await client.getByRole('link', { name: 'Invoices' }).first().click();
    await client.getByRole('link', { name: issuedNo ?? '' }).click();
    await expect(client.getByText('TalentBridge Private Limited')).toBeVisible();
    await expect(client.getByRole('button', { name: 'Record payment' })).toHaveCount(0);
  });
});
