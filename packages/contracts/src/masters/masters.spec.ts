import { CreateMasterRequestSchema, masterSlug } from './masters';
import { ListAuditLogsQuerySchema } from '../audit/audit-logs';

describe('masterSlug', () => {
  it('keeps symbol-bearing skill names distinct', () => {
    expect(masterSlug('C++')).toBe('c-plus-plus');
    expect(masterSlug('C#')).toBe('c-sharp');
    expect(masterSlug('C')).toBe('c');
    expect(masterSlug('.NET')).toBe('net');
    expect(masterSlug('Node.js')).toBe('node-js');
  });

  it('folds case, accents and punctuation', () => {
    expect(masterSlug('  Sales & Marketing ')).toBe('sales-and-marketing');
    expect(masterSlug('Café Operations')).toBe('cafe-operations');
  });
});

describe('CreateMasterRequestSchema', () => {
  it('de-duplicates aliases and applies defaults', () => {
    const parsed = CreateMasterRequestSchema.parse({ name: 'JavaScript', aliases: ['JS', 'js'] });
    expect(parsed).toEqual({ name: 'JavaScript', aliases: ['js'], sortOrder: 0 });
  });

  it('rejects names without letters or digits', () => {
    expect(CreateMasterRequestSchema.safeParse({ name: '---' }).success).toBe(false);
  });
});

describe('ListAuditLogsQuerySchema', () => {
  it('rejects an inverted date range', () => {
    expect(
      ListAuditLogsQuerySchema.safeParse({ from: '2026-11-02', to: '2026-11-01' }).success,
    ).toBe(false);
  });

  it('accepts a dotted action prefix', () => {
    expect(ListAuditLogsQuerySchema.parse({ action: 'auth.login' }).action).toBe('auth.login');
  });
});
