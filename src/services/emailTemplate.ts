// src/services/emailTemplate.ts
// Version HTML des e-mails ; la version texte reste envoyée en parallèle.

import { cardImageUrl } from './whatsappCard.js';

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function buildEmailHtml(subject: string, text: string): string {
  const image = cardImageUrl();
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('');

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:12px 8px;background:#eef3f8;font-family:Arial,sans-serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px">
    ${
      image
        ? `<tr><td style="background:#0b3d66"><img src="${escapeHtml(image)}" alt="SAINT-JUDE" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0;color:#ffffff"></td></tr>`
        : '<tr><td style="background:#0b3d66;color:#ffffff;padding:12px 16px;font-size:18px;font-weight:bold">SAINT-JUDE</td></tr>'
    }
    <tr><td style="padding:16px;font-size:15px;word-break:break-word;line-height:1.5">
      <h1 style="margin:0 0 16px;font-size:18px;color:#0b3d66">${escapeHtml(subject)}</h1>
      ${paragraphs}
    </td></tr>
  </table>
</body>
</html>`;
}