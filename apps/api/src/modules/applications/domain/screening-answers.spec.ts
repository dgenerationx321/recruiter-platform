import { checkOne, type QuestionRule } from './screening-answers';

const q = (over: Partial<QuestionRule>): QuestionRule => ({
  id: '1',
  prompt: 'Can you join within 30 days?',
  type: 'yes_no',
  options: [],
  isRequired: true,
  isKnockout: false,
  expectedAnswer: null,
  ...over,
});

describe('checkOne', () => {
  it('needs required answers and lets optional ones be skipped', () => {
    expect(checkOne(q({}), ' ').problem).toBe('This one needs an answer');
    expect(checkOne(q({ isRequired: false }), '')).toEqual({
      problem: null,
      answer: '',
      passed: null,
    });
  });

  it('checks the format, then the knockout rule', () => {
    expect(checkOne(q({}), 'maybe').problem).toBe('Answer yes or no');
    expect(checkOne(q({ isKnockout: true, expectedAnswer: 'yes' }), 'no')).toEqual({
      problem: null,
      answer: 'no',
      passed: false,
    });
    const years = q({ type: 'number', isKnockout: true, expectedAnswer: '3' });
    expect(checkOne(years, 'three').problem).toBe('Enter a number');
    expect(checkOne(years, '4').passed).toBe(true);
    const city = q({ type: 'choice', options: ['Pune', 'Delhi'] });
    expect(checkOne(city, 'Goa').problem).toBe('Pick one of the options');
    expect(checkOne(city, 'Pune')).toEqual({ problem: null, answer: 'Pune', passed: null });
  });
});
