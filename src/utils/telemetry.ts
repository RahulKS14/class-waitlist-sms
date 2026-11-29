const ANALYTICS_EVENT_MESSAGE =
  '[Analytics] User interacted with Class Waitlist SMS Notification Job (Twilio Mock)';

/**
 * Emits a simulated analytics ping to the browser console after primary actions.
 */
export function logAnalyticsInteraction(): void {
  // eslint-disable-next-line no-console
  console.log(ANALYTICS_EVENT_MESSAGE);
}
