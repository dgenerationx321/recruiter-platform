import { sanitizePageHtml } from './page-content';

describe('sanitizePageHtml', () => {
  it('keeps formatting and drops scripts, styles and handlers', () => {
    expect(
      sanitizePageHtml(
        '<h1>About</h1><p onclick="x()">We <strong>hire</strong></p><script>alert(1)</script><p style="color:red">Hi</p><p> </p>',
      ),
    ).toBe('<h2>About</h2><p>We <strong>hire</strong></p><p>Hi</p>');
  });

  it('keeps own-site links in the tab and opens others safely', () => {
    expect(sanitizePageHtml('<a href="/jobs">Jobs</a>')).toBe('<a href="/jobs">Jobs</a>');
    expect(sanitizePageHtml('<a href="https://x.com">X</a>')).toBe(
      '<a href="https://x.com" target="_blank" rel="noopener noreferrer nofollow">X</a>',
    );
    const bad = sanitizePageHtml('<a href="javascript:alert(1)">bad</a>');
    expect(bad).not.toContain('javascript');
    expect(bad).not.toContain('href');
  });
});
