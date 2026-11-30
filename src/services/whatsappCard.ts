// src/services/whatsappCard.ts
// « Carte » WhatsApp : bandeau SAINT-JUDE + texte mis en forme en légende.

/** Limite de Meta pour la légende d'une image. */
const CAPTION_MAX = 1024;

/** URL publique HTTPS de l'image (variable WHATSAPP_CARD_IMAGE_URL). Vide = pas de carte. */
export function cardImageUrl(): string {
  const url = (process.env.WHATSAPP_CARD_IMAGE_URL ?? '').trim();
  return url.startsWith('https://') ? url : '';
}

/** Met en évidence les lignes « Libellé : valeur » d'une réservation. */
const highlight = (text: string) =>
  text.replace(/^(Client|Marchandise|Trajet|Date|Navire|Montant|Motif|Action) : (.+)$/gm, '▪️ *$1 :* $2');

/** null = pas d'image configurée ou texte trop long : on envoie alors un message texte complet. */
export function buildWhatsAppCard(subject: string, text: string): Record<string, unknown> | null {
  const link = cardImageUrl();
  const caption = `*${subject}*\n━━━━━━━━━━━━\n\n${highlight(text)}\n\n_SAINT-JUDE · Transport maritime_`;
  if (!link || caption.length > CAPTION_MAX) return null;
  return { type: 'image', image: { link, caption } };
}