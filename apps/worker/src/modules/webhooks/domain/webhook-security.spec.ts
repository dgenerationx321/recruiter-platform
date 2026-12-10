import { createHmac } from 'node:crypto';
import { isPrivateAddress, signWebhook } from './webhook-security';

describe('webhook security', () => {
  it('signs the timestamp and body together', () => {
    const sig = signWebhook('whsec_test', 1_700_000_000, '{"a":1}');
    const mac = createHmac('sha256', 'whsec_test').update('1700000000.{"a":1}').digest('hex');
    expect(sig).toBe(`t=1700000000,v1=${mac}`);
    expect(signWebhook('whsec_test', 1_700_000_001, '{"a":1}')).not.toBe(sig);
  });

  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.5',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    'fd00::1',
    'fe80::1',
    '::ffff:10.0.0.1',
    'not-an-ip',
  ])('refuses %s', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each(['8.8.8.8', '172.32.0.1', '2606:4700:4700::1111'])('allows %s', (ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });
});
