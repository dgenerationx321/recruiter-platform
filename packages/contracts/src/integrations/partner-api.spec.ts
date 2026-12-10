import { CreateApiKeySchema, parseApiKey } from './partner-api';

describe('partner API', () => {
  it('reads keys of the right shape only', () => {
    const secret = 'a'.repeat(43);
    expect(parseApiKey(`rk_AbCdE12345_${secret}`)).toEqual({ prefix: 'AbCdE12345', secret });
    expect(parseApiKey(`rk_short_${secret}`)).toBeNull();
    expect(parseApiKey('Bearer nonsense')).toBeNull();
  });

  it('expires keys after a year unless told otherwise', () => {
    expect(CreateApiKeySchema.parse({ name: 'CRM', scopes: ['leads:read'] }).expiresInDays).toBe(
      365,
    );
    expect(CreateApiKeySchema.safeParse({ name: 'CRM', scopes: [] }).success).toBe(false);
  });
});
