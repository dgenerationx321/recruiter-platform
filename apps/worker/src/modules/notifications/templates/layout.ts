/**
 * Transactional email layout. Table-based with inline styles because email clients (Outlook,
 * Gmail) ignore most CSS; 560 px wide, readable on phones. Message templates in the database
 * (FR-ADM-07) replace these once the template editor exists.
 */
export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

const BRAND = '#3B44D6';
const INK = '#16181D';
const MUTED = '#5B6170';
const LINE = '#E6E8EE';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 8px">
  <tr><td style="border-radius:8px;background:${BRAND}">
    <a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px">${escapeHtml(label)}</a>
  </td></tr>
</table>`;
}

export function codeBlock(code: string): string {
  return `<div style="margin:24px 0 8px;padding:18px 0;border:1px solid ${LINE};border-radius:10px;text-align:center;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:32px;font-weight:600;letter-spacing:10px;color:${INK}">${escapeHtml(code)}</div>`;
}

export function paragraph(html: string): string {
  return `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${INK}">${html}</p>`;
}

export function note(html: string): string {
  return `<p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:${MUTED}">${html}</p>`;
}

export function layout(options: { preheader: string; heading: string; body: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(options.heading)}</title>
</head>
<body style="margin:0;padding:0;background:#F5F6F8">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(options.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F6F8">
  <tr><td align="center" style="padding:32px 16px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
      <tr><td style="padding:0 4px 18px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:17px;font-weight:700;letter-spacing:-0.2px;color:${INK}">
        <span style="display:inline-block;width:10px;height:10px;margin-right:8px;border-radius:3px;background:${BRAND}"></span>TalentBridge
      </td></tr>
      <tr><td style="padding:32px;background:#ffffff;border:1px solid ${LINE};border-radius:14px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
        <h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;font-weight:650;color:${INK}">${escapeHtml(options.heading)}</h1>
        ${options.body}
      </td></tr>
      <tr><td style="padding:18px 4px 0;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:${MUTED}">
        You received this email because of activity on your TalentBridge account. If this wasn't you, you can ignore it.
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
