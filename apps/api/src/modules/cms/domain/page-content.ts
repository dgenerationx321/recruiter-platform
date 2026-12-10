import sanitizeHtml from 'sanitize-html';

/**
 * Site pages are written in the same rich-text editor as job descriptions and shown to the
 * public, so only formatting tags survive. External links open safely.
 */
const PAGE_POLICY: sanitizeHtml.IOptions = {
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
  allowedAttributes: { a: ['href', 'target', 'rel'] },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs): sanitizeHtml.Tag => {
      const href = attribs.href ?? '';
      // Links within our own site stay in the same tab.
      const internal = href.startsWith('/') && !href.startsWith('//');
      const out: sanitizeHtml.Attributes = internal
        ? { href }
        : { href, target: '_blank', rel: 'noopener noreferrer nofollow' };
      return { tagName, attribs: out };
    },
    h1: 'h2',
  },
  exclusiveFilter: (frame) => frame.tag === 'p' && !frame.text.trim(),
};

export function sanitizePageHtml(html: string): string {
  return sanitizeHtml(html, PAGE_POLICY).trim();
}
