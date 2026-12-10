import { WebhookEndpointRequestSchema, webhookRetryDelayMs } from './webhooks';

describe('webhooks', () => {
  it('backs off between retries and caps the wait', () => {
    expect(webhookRetryDelayMs(1)).toBe(60_000);
    expect(webhookRetryDelayMs(3)).toBe(30 * 60_000);
    expect(webhookRetryDelayMs(9)).toBe(720 * 60_000);
  });

  it('needs an http(s) address and at least one event, each once', () => {
    const ok = WebhookEndpointRequestSchema.safeParse({
      name: 'Enterbase CRM',
      url: 'https://crm.example.com/hooks/recruit',
      events: ['lead.created'],
    });
    expect(ok.success && ok.data.active).toBe(true);
    expect(
      WebhookEndpointRequestSchema.safeParse({
        name: 'X1',
        url: 'ftp://x.com',
        events: ['lead.created'],
      }).success,
    ).toBe(false);
    expect(
      WebhookEndpointRequestSchema.safeParse({
        name: 'CRM',
        url: 'https://x.com',
        events: ['lead.created', 'lead.created'],
      }).success,
    ).toBe(false);
  });
});
