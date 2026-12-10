import { canCancel, canCredit, canTakePayment, settledStatus } from './invoice-rules';

describe('invoice rules', () => {
  it('settles once payments and credits cover the total', () => {
    expect(settledStatus(100, 0, 0)).toBe('issued');
    expect(settledStatus(100, 40, 0)).toBe('partially_paid');
    expect(settledStatus(100, 40, 60)).toBe('paid');
    expect(settledStatus(100, 0, 100)).toBe('paid');
  });

  it('guards each action by status', () => {
    expect(canTakePayment('draft')).toBe(false);
    expect(canTakePayment('partially_paid')).toBe(true);
    expect(canCredit('paid')).toBe(true);
    expect(canCredit('cancelled')).toBe(false);
    expect(canCancel('issued', 0, 0)).toBe(true);
    expect(canCancel('issued', 1, 0)).toBe(false);
    expect(canCancel('paid', 0, 0)).toBe(false);
  });
});
