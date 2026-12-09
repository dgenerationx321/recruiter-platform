import { button, type EmailContent, escapeHtml, layout, paragraph } from './layout';

/** A short message with one call to action: the shape of every activity email. */
export function activityEmail(input: {
  fullName: string | null;
  heading: string;
  lines: string[];
  link: string;
  cta: string;
}): EmailContent {
  const greeting = input.fullName ? `Hi ${input.fullName},` : 'Hi,';
  return {
    subject: input.heading,
    html: layout({
      preheader: input.lines[0] ?? input.heading,
      heading: input.heading,
      body:
        paragraph(escapeHtml(greeting)) +
        input.lines.map((l) => paragraph(escapeHtml(l))).join('') +
        button(input.link, input.cta),
    }),
    text: [greeting, '', ...input.lines, '', `${input.cta}: ${input.link}`].join('\n'),
  };
}
