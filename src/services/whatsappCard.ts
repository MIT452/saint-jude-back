// src/services/whatsappCard.ts
// « Carte » WhatsApp : image du bateau + texte en légende.

/** Limite de Meta pour la légende d'une image. */
const CAPTION_MAX = 1024;

/** URL publique HTTPS de l'image (variable WHATSAPP_CARD_IMAGE_URL). Vide = pas de carte. */
export function cardImageUrl(): string {
  const url = (process.env.WHATSAPP_CARD_IMAGE_URL ?? '').trim();
  return url.startsWith('https://') ? url : '';
}

/** null = pas d'image configurée ou texte trop long : on envoie alors un message texte complet. */
export function buildWhatsAppCard(subject: string, text: string): Record<string, unknown> | null {
  const link = cardImageUrl();
  const caption = `*${subject}*\n\n${text}\n\n_SAINT-JUDE_`;
  if (!link || caption.length > CAPTION_MAX) return null;
  return { type: 'image', image: { link, caption } };
}