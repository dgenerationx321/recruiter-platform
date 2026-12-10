import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Razorpay payment links (e2e)', () => {
  let ctx: TestContext;
  let server: Server;
  let finance: CookieJar;
  let invoiceId: string;
  const calls: { method: string; url: string; body: string; auth: string }[] = [];
  const KEYS = [
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_WEBHOOK_SECRET',
    'RAZORPAY_API_URL',
  ];
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    let n = 0;
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c: Buffer) => (body += c.toString()));
      req.on('end', () => {
        calls.push({
          method: req.method ?? '',
          url: req.url ?? '',
          body,
          auth: String(req.headers.authorization),
        });
        res.setHeader('content-type', 'application/json');
        n += 1;
        res.end(JSON.stringify({ id: `plink_${n}`, short_url: `https://rzp.io/i/test${n}` }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    for (const k of KEYS) saved[k] = process.env[k];
    Object.assign(process.env, {
      RAZORPAY_KEY_ID: 'rzp_test_key',
      RAZORPAY_KEY_SECRET: 'rzp_test_secret',
      RAZORPAY_WEBHOOK_SECRET: 'whsec_rzp',
      RAZORPAY_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    });
    ctx = await TestContext.create();
    const founder = await ctx.createUser({ roleKey: 'super_admin' });
    finance = await ctx.signIn(founder);
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme Bank', legalName: 'Acme Bank Ltd' },
    });
    invoiceId = newId();
    await ctx.prisma.invoice.create({
      data: {
        id: invoiceId,
        orgId: ctx.platformOrgId,
        clientOrgId,
        invoiceNo: 'INV/2026-27/0042',
        kind: 'placement',
        status: 'issued',
        issueDate: new Date('2026-12-01T00:00:00Z'),
        dueDate: new Date('2026-12-31T00:00:00Z'),
        subtotalPaise: 1_00_000_00n,
        cgstPaise: 0n,
        sgstPaise: 0n,
        igstPaise: 18_000_00n,
        totalPaise: 1_18_000_00n,
        createdBy: founder.id,
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    await new Promise((resolve) => server.close(resolve));
  });

  const sign = (raw: string) => createHmac('sha256', 'whsec_rzp').update(raw).digest('hex');
  const webhook = (event: object, signature?: string) => {
    const raw = JSON.stringify(event);
    return ctx
      .http()
      .post('/public/webhooks/razorpay')
      .set('content-type', 'application/json')
      .set('x-razorpay-signature', signature ?? sign(raw))
      .send(raw);
  };
  const paid = (linkId: string, paymentId: string, amount: number) => ({
    event: 'payment_link.paid',
    payload: {
      payment_link: { entity: { id: linkId } },
      payment: { entity: { id: paymentId, amount } },
    },
  });

  it('makes a link for the balance and replaces an older one', async () => {
    const first = await finance
      .apply(ctx.http().post(`/admin/invoices/${invoiceId}/payment-link`))
      .expect(201);
    expect(first.body).toMatchObject({
      onlinePayments: true,
      paymentLink: { url: 'https://rzp.io/i/test1', status: 'created', amountPaise: 1_18_000_00 },
    });
    const created = JSON.parse(calls[0]!.body) as { amount: number; reference_id: string };
    expect(created).toMatchObject({ amount: 1_18_000_00, reference_id: 'INV/2026-27/0042' });
    expect(calls[0]!.auth).toBe(
      `Basic ${Buffer.from('rzp_test_key:rzp_test_secret').toString('base64')}`,
    );

    const second = await finance
      .apply(ctx.http().post(`/admin/invoices/${invoiceId}/payment-link`))
      .expect(201);
    expect(second.body.paymentLink.url).toBe('https://rzp.io/i/test3');
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST /v1/payment_links',
      'POST /v1/payment_links/plink_1/cancel',
      'POST /v1/payment_links',
    ]);
  });

  it('records the payment once from a signed webhook', async () => {
    await webhook(paid('plink_3', 'pay_A1', 1_18_000_00), 'bad-signature').expect(401);
    await webhook(paid('plink_3', 'pay_A1', 1_18_000_00)).expect(200);
    // Razorpay may deliver the same event again.
    await webhook(paid('plink_3', 'pay_A1', 1_18_000_00)).expect(200);
    const invoice = await ctx.prisma.invoice.findUniqueOrThrow({
      where: { id: invoiceId },
      include: { payments: true },
    });
    expect(invoice.status).toBe('paid');
    expect(invoice.payments).toEqual([
      expect.objectContaining({ method: 'online', reference: 'pay_A1', amountPaise: 1_18_000_00n }),
    ]);
    const detail = await finance.apply(ctx.http().get(`/admin/invoices/${invoiceId}`)).expect(200);
    expect(detail.body.paymentLink).toMatchObject({ status: 'paid', paidAt: expect.any(String) });
    // Nothing is owed now: no new link.
    await finance.apply(ctx.http().post(`/admin/invoices/${invoiceId}/payment-link`)).expect(409);
  });

  it('ignores events for links it does not know', async () => {
    await webhook(paid('plink_unknown', 'pay_X', 100)).expect(200);
    expect(await ctx.prisma.payment.count({ where: { reference: 'pay_X' } })).toBe(0);
  });
});
