export const DEFAULT_OFFICIAL_WHATSAPP = "+91 8593917372";

/**
 * Strips formatting and normalizes 10- or leading-zero 11-digit Indian mobile numbers
 * to full international digits (e.g. "918593917372") for wa.me and tel: links.
 */
export function normalizeWhatsappDigits(raw: string): string {
  const cleaned = raw.replace(/[^\d]/g, "").replace(/^00/, "");
  if (cleaned.length === 10 && /^[6-9]/.test(cleaned)) {
    return `91${cleaned}`;
  }
  if (cleaned.length === 11 && /^0[6-9]/.test(cleaned)) {
    return `91${cleaned.slice(1)}`;
  }
  return cleaned;
}

/**
 * Formats a user-entered WhatsApp number for storage while adding "+91 " to
 * local Indian numbers that omit the country code.
 */
export function formatStoredWhatsappNumber(raw: string): string {
  const trimmed = raw.trim().slice(0, 32);
  const cleaned = trimmed.replace(/[^\d]/g, "").replace(/^00/, "");
  const normalized = normalizeWhatsappDigits(trimmed);
  if (normalized !== cleaned && normalized.startsWith("91") && normalized.length === 12) {
    return `+91 ${normalized.slice(2)}`;
  }
  return trimmed;
}

/**
 * Formats an official phone/WhatsApp number cleanly for display (e.g. "+91 85939 17372").
 */
export function formatDisplayWhatsappNumber(raw?: string): string {
  const source = raw?.trim() || DEFAULT_OFFICIAL_WHATSAPP;
  const digits = normalizeWhatsappDigits(source);
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return source.startsWith("+") ? source : digits ? `+${digits}` : "+91 85939 17372";
}

export function buildTelHref(raw?: string): string {
  const digits = normalizeWhatsappDigits(raw?.trim() || DEFAULT_OFFICIAL_WHATSAPP);
  return `tel:+${digits || "918593917372"}`;
}

export function buildWhatsappChatUrl(raw?: string, message?: string): string {
  const digits = normalizeWhatsappDigits(raw?.trim() || DEFAULT_OFFICIAL_WHATSAPP) || "918593917372";
  return message
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : `https://wa.me/${digits}`;
}
