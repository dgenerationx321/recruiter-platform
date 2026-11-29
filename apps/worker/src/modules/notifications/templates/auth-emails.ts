import {
  button,
  codeBlock,
  type EmailContent,
  escapeHtml,
  layout,
  note,
  paragraph,
} from './layout';

export function signInCodeEmail(input: { code: string; minutes: number }): EmailContent {
  const subject = `${input.code} is your TalentBridge sign-in code`;
  return {
    subject,
    html: layout({
      preheader: `Your code expires in ${input.minutes} minutes.`,
      heading: 'Your sign-in code',
      body:
        paragraph('Enter this code to sign in to TalentBridge.') +
        codeBlock(input.code) +
        note(
          `It expires in ${input.minutes} minutes. Never share it: TalentBridge staff will never ask for it.`,
        ),
    }),
    text: [
      'Your TalentBridge sign-in code',
      '',
      input.code,
      '',
      `It expires in ${input.minutes} minutes. Never share it: TalentBridge staff will never ask for it.`,
    ].join('\n'),
  };
}

export function inviteEmail(input: {
  fullName: string | null;
  link: string;
  days: number;
}): EmailContent {
  const greeting = input.fullName ? `Hi ${escapeHtml(input.fullName)},` : 'Hi,';
  return {
    subject: 'You have been invited to TalentBridge',
    html: layout({
      preheader: 'Set your password to get started.',
      heading: 'Join your team on TalentBridge',
      body:
        paragraph(greeting) +
        paragraph(
          'An administrator has created a TalentBridge account for you. Set a password and turn on two-step verification to get started.',
        ) +
        button(input.link, 'Accept invite') +
        note(
          `This link works once and expires in ${input.days} days. If the button does not work, paste this address into your browser:<br><span style="word-break:break-all">${escapeHtml(input.link)}</span>`,
        ),
    }),
    text: [
      input.fullName ? `Hi ${input.fullName},` : 'Hi,',
      '',
      'An administrator has created a TalentBridge account for you.',
      'Set a password and turn on two-step verification to get started:',
      '',
      input.link,
      '',
      `This link works once and expires in ${input.days} days.`,
    ].join('\n'),
  };
}

export function passwordResetEmail(input: { link: string; minutes: number }): EmailContent {
  return {
    subject: 'Reset your TalentBridge password',
    html: layout({
      preheader: `This link expires in ${input.minutes} minutes.`,
      heading: 'Reset your password',
      body:
        paragraph('We received a request to reset the password for your TalentBridge account.') +
        button(input.link, 'Choose a new password') +
        note(
          `The link works once and expires in ${input.minutes} minutes. Resetting signs you out on every device. If you did not ask for this, ignore this email; your password stays the same.<br><br><span style="word-break:break-all">${escapeHtml(input.link)}</span>`,
        ),
    }),
    text: [
      'Reset your TalentBridge password',
      '',
      input.link,
      '',
      `The link works once and expires in ${input.minutes} minutes. Resetting signs you out on every device.`,
      'If you did not ask for this, ignore this email; your password stays the same.',
    ].join('\n'),
  };
}

export function signInCodeSms(code: string, minutes: number): string {
  return `${code} is your TalentBridge sign-in code. Valid for ${minutes} min. Do not share it with anyone.`;
}
