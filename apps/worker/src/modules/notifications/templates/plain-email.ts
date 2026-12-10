import { type EmailContent, escapeHtml, layout, paragraph } from './layout';

/** A message a recruiter wrote (from a template): their words, paragraph by paragraph. */
export function plainEmail(input: { subject: string; body: string }): EmailContent {
  const paragraphs = input.body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    subject: input.subject,
    html: layout({
      preheader: paragraphs[0]?.slice(0, 120) ?? input.subject,
      heading: input.subject,
      body: paragraphs.map((p) => paragraph(escapeHtml(p).replace(/\n/g, '<br>'))).join(''),
    }),
    text: input.body,
  };
}
