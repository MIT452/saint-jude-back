// src/services/emailTemplate.ts
// Version HTML des e-mails ; la version texte reste envoyée en parallèle.

import { cardImageUrl } from './whatsappCard.js';

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const DETAIL = /^(Client|Marchandise|Trajet|Date|Navire|Montant|Motif) : (.+)$/;

const paragraph = (lines: string[]) =>
  `<p style="margin:0 0 14px">${lines.map(escapeHtml).join('<br>')}</p>`;

const detailsTable = (rows: RegExpMatchArray[]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#f5f8fb;border-left:3px solid #c9a24b">${rows
    .map(
      ([, label, value]) =>
        `<tr><td style="padding:6px 12px;color:#64748b;font-size:13px;width:110px;vertical-align:top">${escapeHtml(label)}</td><td style="padding:6px 12px 6px 0;font-weight:bold;font-size:14px">${escapeHtml(value)}</td></tr>`,
    )
    .join('')}</table>`;

/** Un bloc composé uniquement de détails devient un tableau, sinon un paragraphe. */
function renderBlock(block: string): string {
  const lines = block.split('\n');
  const rows = lines.map((l) => l.match(DETAIL));
  return rows.every((r) => r !== null) ? detailsTable(rows as RegExpMatchArray[]) : paragraph(lines);
}

export function buildEmailHtml(subject: string, text: string): string {
  const image = cardImageUrl();
  const content = text.split(/\n{2,}/).map(renderBlock).join('');

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:16px 8px;background:#eef3f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dbe4ee">
    ${
      image
        ? `<tr><td style="background:#0b3d66"><img src="${escapeHtml(image)}" alt="SAINT-JUDE" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0;color:#ffffff"></td></tr>`
        : '<tr><td style="background:#0b3d66;color:#ffffff;padding:16px 20px;font-size:20px;font-weight:bold;letter-spacing:1px">SAINT-JUDE</td></tr>'
    }
    <tr><td style="height:3px;line-height:3px;font-size:0;background:#c9a24b">&nbsp;</td></tr>
    <tr><td style="padding:22px 20px 8px;font-size:15px;line-height:1.6;word-break:break-word">
      <h1 style="margin:0 0 16px;font-size:18px;line-height:1.35;color:#0b3d66">${escapeHtml(subject)}</h1>
      ${content}
    </td></tr>
    <tr><td style="padding:14px 20px;border-top:1px solid #e5edf5;font-size:12px;line-height:1.5;color:#64748b;text-align:center">
      <strong style="color:#0b3d66">SAINT-JUDE</strong> · Transport maritime, Madagascar<br>
      Message automatique envoyé par SAINT-JUDE.
    </td></tr>
  </table>
</body>
</html>`;
}