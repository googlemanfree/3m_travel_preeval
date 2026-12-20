export const OTTAWA_WHATSAPP_NUMBER = "237694292843";
export const OTTAWA_WHATSAPP_DISPLAY = "+237 694 292 843";

export const ottawaWhatsAppUrl = (message: string) =>
  `https://wa.me/${OTTAWA_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
