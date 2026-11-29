import { masterSlug } from '@recruit/contracts';
import sanitizeHtml from 'sanitize-html';

/**
 * Job descriptions arrive as HTML from a rich-text editor and are shown on the public job board,
 * so only formatting tags survive. Links are forced to open safely and never pass referrer or
 * ranking credit.
 */
const DESCRIPTION_POLICY: sanitizeHtml.IOptions = {
  allowedTags: [
    'p',
    'br',
    'strong',
    'b',
    'em',
    'i',
    'u',
    'ul',
    'ol',
    'li',
    'h2',
    'h3',
    'h4',
    'blockquote',
    'a',
  ],
  // transformTags runs first, so the forced target/rel must be allowed here.
  allowedAttributes: { a: ['href', 'target', 'rel'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', {
      target: '_blank',
      rel: 'noopener noreferrer nofollow',
    }),
    // Editors emit h1 for big headings; the page title is the only h1.
    h1: 'h2',
  },
  exclusiveFilter: (frame) => frame.tag === 'p' && !frame.text.trim(),
};

export function sanitizeDescription(html: string): string {
  return sanitizeHtml(html, DESCRIPTION_POLICY).trim();
}

/**
 * Public URL key: the title plus the end of the job id, e.g. "senior-java-developer-7k2m9q".
 * The id suffix keeps it unique without a lookup; it is fixed once the job is published.
 */
export function jobSlug(title: string, id: string): string {
  const base = masterSlug(title).slice(0, 180).replace(/-+$/, '') || 'job';
  return `${base}-${id.slice(-6).toLowerCase()}`;
}
