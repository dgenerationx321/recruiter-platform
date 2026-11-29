import { ErrorCodeSchema, ErrorResponseSchema } from './error';

describe('ErrorCodeSchema', () => {
  it.each(['NOT_FOUND', 'APPLICATION_DUPLICATE', 'AI_SCORE_V2_FAILED'])('accepts %s', (code) => {
    expect(ErrorCodeSchema.safeParse(code).success).toBe(true);
  });

  it.each(['notFound', 'NOT__FOUND', '_NOT_FOUND', 'NOT_FOUND_', 'Not_Found', ''])(
    'rejects %j',
    (code) => {
      expect(ErrorCodeSchema.safeParse(code).success).toBe(false);
    },
  );
});

describe('ErrorResponseSchema', () => {
  it('accepts the documented envelope', () => {
    const body = {
      error: {
        code: 'APPLICATION_DUPLICATE',
        message: 'Already applied',
        details: { jobId: 'j1' },
        requestId: 'r1',
      },
    };
    expect(ErrorResponseSchema.parse(body)).toEqual(body);
  });

  it('requires requestId', () => {
    expect(
      ErrorResponseSchema.safeParse({ error: { code: 'NOT_FOUND', message: 'x' } }).success,
    ).toBe(false);
  });
});
