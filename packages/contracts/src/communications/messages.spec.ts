import {
  maskAddress,
  MessageTemplateRequestSchema,
  renderTemplate,
  unknownVariables,
} from './messages';

describe('message templates', () => {
  it('fills known placeholders and blanks missing ones', () => {
    expect(
      renderTemplate('Hi {{ first_name }}, about {{job_title}} at {{company}}.', {
        first_name: 'Asha',
        job_title: 'QA Lead',
      }),
    ).toBe('Hi Asha, about QA Lead at .');
  });

  it('flags placeholders it does not know', () => {
    expect(unknownVariables('Hi {{first_name}} {{nick}} {{nick}}')).toEqual(['nick']);
  });

  it('needs a subject for email and keeps SMS short', () => {
    expect(
      MessageTemplateRequestSchema.safeParse({ name: 'Ping', channel: 'email', body: 'Hi' })
        .success,
    ).toBe(false);
    expect(
      MessageTemplateRequestSchema.safeParse({
        name: 'Ping',
        channel: 'sms',
        body: 'x'.repeat(481),
      }).success,
    ).toBe(false);
    expect(
      MessageTemplateRequestSchema.safeParse({ name: 'Ping', channel: 'whatsapp', body: 'Hi' })
        .success,
    ).toBe(true);
  });

  it('masks addresses', () => {
    expect(maskAddress('asha.rao@example.com')).toBe('a****@example.com');
    expect(maskAddress('+919812345678')).toBe('+91******78');
  });
});
