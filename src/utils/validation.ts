import { sanitizeTextInput } from './sanitize';

const E164_PHONE_REGEX = /^\+[1-9]\d{1,14}$/;
const MAX_NAME_LENGTH = 100;

export interface StudentFormErrors {
  name?: string;
  phone_e164?: string;
}

export interface ValidatedStudentInput {
  sanitizedName: string;
  sanitizedPhone: string;
  errors: StudentFormErrors;
  isValid: boolean;
}

export function isValidE164Phone(phone: string): boolean {
  return E164_PHONE_REGEX.test(phone.trim());
}

export function validateStudentForm(
  rawName: string,
  rawPhone: string,
): ValidatedStudentInput {
  const sanitizedName = sanitizeTextInput(rawName).slice(0, MAX_NAME_LENGTH);
  const sanitizedPhone = sanitizeTextInput(rawPhone).replace(/\s+/g, '');

  const errors: StudentFormErrors = {};

  if (!sanitizedName) {
    errors.name = 'Student name is required.';
  }

  if (!sanitizedPhone) {
    errors.phone_e164 = 'Phone number in E.164 format is required (e.g., +919876543210).';
  } else if (!isValidE164Phone(sanitizedPhone)) {
    errors.phone_e164 =
      'Enter a valid E.164 phone number starting with + and country code (e.g., +919876543210).';
  }

  return {
    sanitizedName,
    sanitizedPhone,
    errors,
    isValid: !errors.name && !errors.phone_e164,
  };
}
