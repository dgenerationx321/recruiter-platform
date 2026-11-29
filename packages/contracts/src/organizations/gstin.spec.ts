import { checkGstin, gstinCheckChar, panFromGstin } from './gstin';
import { CreateOrgRequestSchema, GstinSchema } from './organizations';

// A widely published sample GSTIN with a correct check character.
const VALID = '27AAPFU0939F1ZV';

describe('checkGstin', () => {
  it('accepts a valid GSTIN and computes its check character', () => {
    expect(checkGstin(VALID)).toBeNull();
    expect(gstinCheckChar(VALID.slice(0, 14))).toBe('V');
    expect(panFromGstin(VALID)).toBe('AAPFU0939F');
  });

  it('catches a single typo through the checksum', () => {
    expect(checkGstin('27AAPFU0939F1ZW')).toBe('checksum');
    expect(checkGstin('27AAPFU0938F1ZV')).toBe('checksum');
  });

  it.each([
    '27AAPFU0939F1Z',
    '27AAPFU0939F1ZVX',
    '27aapfu0939f1zv',
    '2AAAPFU0939F1ZV',
    '27AAPF00939F1ZV',
  ])('rejects malformed %s', (value) => {
    expect(checkGstin(value)).toBe('format');
  });

  it('rejects unknown state codes', () => {
    const body = '00AAPFU0939F1Z';
    expect(checkGstin(body + gstinCheckChar(body))).toBe('state');
  });
});

describe('GstinSchema', () => {
  it('normalises spaces and case before checking', () => {
    expect(GstinSchema.parse(' 27aapfu0939f1zv ')).toBe(VALID);
  });

  it('explains what is wrong', () => {
    const result = GstinSchema.safeParse('27AAPFU0939F1ZW');
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(/not valid/);
  });
});

describe('CreateOrgRequestSchema', () => {
  it('treats empty optional form fields as absent and normalises the website', () => {
    const parsed = CreateOrgRequestSchema.parse({
      name: 'Acme Technologies',
      legalName: '',
      gstin: '',
      website: 'acme.in',
      accountManagerId: '',
    });
    expect(parsed).toEqual({ name: 'Acme Technologies', website: 'https://acme.in' });
  });
});
