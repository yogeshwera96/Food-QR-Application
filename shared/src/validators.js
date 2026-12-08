import { MEAL_TYPES } from './constants.js';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_REGEX = /^\+?[1-9]\d{6,14}$/;
export const INDIAN_LOCAL_MOBILE_REGEX = /^[6-9]\d{9}$/;
export const INDIAN_E164_DIGITS_REGEX = /^91[6-9]\d{9}$/;
export const WHATSAPP_DIGITS_REGEX = /^[1-9]\d{9,14}$/;

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function normalizePhone(phone) {
  const cleaned = String(phone || '').trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('00')) {
    return `+${cleaned.slice(2)}`;
  }
  return cleaned;
}

/**
 * Formats a phone number for Meta WhatsApp Cloud API (digits only with country code, e.g. 919876543210).
 * Validates Indian 10-digit / 91-prefixed mobile numbers strictly when applicable.
 */
export function formatWhatsAppNumber(phone, defaultCountryCode = '91') {
  const normalized = normalizePhone(phone);
  if (!normalized) return '';

  const hadPlus = normalized.startsWith('+');
  let digits = normalized.replace(/[^\d]/g, '');

  // Strip leading 0 for local Indian numbers (e.g. 09876543210 -> 9876543210)
  if (!hadPlus && digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  const cc = String(defaultCountryCode || '91').replace(/[^\d]/g, '') || '91';

  // 10-digit number with Indian default country code
  if (!hadPlus && digits.length === 10) {
    if (cc === '91' && !INDIAN_LOCAL_MOBILE_REGEX.test(digits)) {
      return '';
    }
    digits = `${cc}${digits}`;
  }

  // Explicitly validate 91-prefixed Indian mobile numbers (12 digits starting 91[6-9])
  if (digits.startsWith('91') && !INDIAN_E164_DIGITS_REGEX.test(digits)) {
    return '';
  }

  if (!WHATSAPP_DIGITS_REGEX.test(digits)) {
    return '';
  }

  return digits;
}

export function isValidWhatsAppNumber(phone, defaultCountryCode = '91') {
  return Boolean(formatWhatsAppNumber(phone, defaultCountryCode));
}

export function isValidEmail(email) {
  return EMAIL_REGEX.test(normalizeEmail(email));
}

export function isValidPhone(phone) {
  return PHONE_REGEX.test(normalizePhone(phone));
}

export function isValidMealType(mealType) {
  return mealType === MEAL_TYPES.LUNCH || mealType === MEAL_TYPES.DINNER;
}
