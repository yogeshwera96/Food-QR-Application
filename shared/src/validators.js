import { MEAL_TYPES } from './constants.js';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_REGEX = /^\+?[1-9]\d{6,14}$/;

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

export function isValidEmail(email) {
  return EMAIL_REGEX.test(normalizeEmail(email));
}

export function isValidPhone(phone) {
  return PHONE_REGEX.test(normalizePhone(phone));
}

export function isValidMealType(mealType) {
  return mealType === MEAL_TYPES.LUNCH || mealType === MEAL_TYPES.DINNER;
}
