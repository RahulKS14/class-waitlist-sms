import { sanitizeTextInput } from '../utils/sanitize';
import { isValidE164Phone } from '../utils/validation';

export interface MockTwilioRequest {
  to: string;
  body: string;
  simulateFailure?: boolean;
}

export interface MockTwilioResult {
  success: boolean;
  sid: string | null;
  sentAt: string | null;
  error: string | null;
}

/**
 * Simulates a Twilio Programmable Messaging API call in-browser without real API keys.
 */
export function sendSms(request: MockTwilioRequest): MockTwilioResult {
  const to = sanitizeTextInput(request.to);
  const body = sanitizeTextInput(request.body);
  const fromPlaceholder =
    import.meta.env.VITE_TWILIO_FROM_NUMBER ?? '+15550000000';

  if (!isValidE164Phone(to)) {
    const error = 'Twilio Mock 400: Recipient phone number is not valid E.164.';
    console.warn('[Twilio Mock] Failed SMS dispatch', { to, fromPlaceholder, error });
    return {
      success: false,
      sid: null,
      sentAt: null,
      error,
    };
  }

  if (request.simulateFailure) {
    const error = 'Twilio Mock 502: Simulated upstream carrier delivery failure.';
    console.warn('[Twilio Mock] Failed SMS dispatch', { to, fromPlaceholder, error });
    return {
      success: false,
      sid: null,
      sentAt: null,
      error,
    };
  }

  const sid = `SM_MOCK_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const sentAt = new Date().toISOString();

  console.info('[Twilio Mock] Dispatched SMS', {
    sid,
    from: fromPlaceholder,
    to,
    body,
    sentAt,
  });

  return {
    success: true,
    sid,
    sentAt,
    error: null,
  };
}
