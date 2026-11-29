import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { WaitlistEntryWithStudent } from './types/waitlist';

const SAMPLE_CLASS = {
  id: 'cls_01',
  name: 'Reformer Pilates 101',
  instructor: 'Maya Lin',
  start_time: '2026-12-02T15:00:00Z',
  capacity: 8,
  enrolled_count: 7,
  waiting_count: 1,
};

function createWorkingMockApi() {
  const entries: WaitlistEntryWithStudent[] = [
    {
      id: 'wl_01',
      class_id: 'cls_01',
      student_id: 'stu_01',
      position: 1,
      status: 'waiting',
      joined_at: '2026-11-29T10:00:00Z',
      student: {
        id: 'stu_01',
        name: 'Elena Vance',
        phone_e164: '+14155550111',
        created_at: '2026-11-29T10:00:00Z',
      },
    },
  ];

  const notifications: Array<{
    id: string;
    waitlist_entry_id: string;
    to_phone: string;
    message: string;
    status: 'queued' | 'sent' | 'failed';
    attempts: number;
    sent_at: string | null;
    error: string | null;
  }> = [];

  return {
    listClasses: vi.fn().mockImplementation(() => Promise.resolve([SAMPLE_CLASS])),
    getClassWaitlist: vi.fn().mockImplementation(() =>
      Promise.resolve({
        class: SAMPLE_CLASS,
        entries: entries.map((e) => ({ ...e })),
      }),
    ),
    addStudentToWaitlist: vi
      .fn()
      .mockImplementation((_classId: string, payload: { name: string; phone_e164: string }) => {
        const entry = {
          id: `wl_${String(entries.length + 1)}`,
          class_id: 'cls_01',
          student_id: `stu_${String(entries.length + 1)}`,
          position: entries.length + 1,
          status: 'waiting' as const,
          joined_at: '2026-11-29T12:00:00Z',
          student: {
            id: `stu_${String(entries.length + 1)}`,
            name: payload.name,
            phone_e164: payload.phone_e164,
            created_at: '2026-11-29T12:00:00Z',
          },
        };
        entries.push(entry);
        return Promise.resolve(entry);
      }),
    removeFromWaitlist: vi.fn().mockResolvedValue({ removed_id: 'wl_01', class_id: 'cls_01' }),
    notifyNextInLine: vi.fn().mockImplementation(() => {
      const firstEntry = entries[0];
      if (!firstEntry) {
        throw new Error('Missing seeded test waitlist entry');
      }
      const updatedEntry = { ...firstEntry, status: 'notified' as const };
      entries[0] = updatedEntry;
      const sms = {
        id: 'sms_01',
        waitlist_entry_id: 'wl_01',
        to_phone: '+14155550111',
        message: 'Spot open in Reformer Pilates 101.',
        status: 'sent' as const,
        attempts: 1,
        sent_at: '2026-11-29T12:05:00Z',
        error: null,
      };
      notifications.push(sms);
      return Promise.resolve({ entry: updatedEntry, notification: sms });
    }),
    listNotifications: vi.fn().mockImplementation(() => Promise.resolve([...notifications])),
    retrySmsNotification: vi.fn(),
  };
}

describe('Class Waitlist SMS Notification Job — Validation, Resilience, XSS, Telemetry & a11y', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks submit on empty name or non-E.164 phone, sets aria-invalid="true", and shows red error styling + message', async () => {
    const user = userEvent.setup();
    const mockApi = createWorkingMockApi();

    render(<App api={mockApi} />);
    await user.click(await screen.findByRole('button', { name: /Reformer Pilates 101/i }));

    const nameInput = screen.getByLabelText(/student name/i);
    const phoneInput = screen.getByLabelText(/phone/i);
    const submitBtn = screen.getByRole('button', { name: /add to waitlist/i });

    // Submit with empty name and invalid phone
    await user.type(phoneInput, '9876543210');
    await user.click(submitBtn);

    expect(mockApi.addStudentToWaitlist).not.toHaveBeenCalled();
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    expect(phoneInput).toHaveAttribute('aria-invalid', 'true');

    const alerts = screen.getAllByRole('alert');
    expect(alerts.length).toBeGreaterThanOrEqual(1);
    expect(nameInput.className).toMatch(/error|invalid/i);
    expect(phoneInput.className).toMatch(/error|invalid/i);

    // Fix inputs with valid name and E.164 phone (+919876543210)
    await user.type(nameInput, 'Aarav Mehta');
    await user.clear(phoneInput);
    await user.type(phoneInput, '+919876543210');
    await user.click(submitBtn);

    await waitFor(() => {
      expect(mockApi.addStudentToWaitlist).toHaveBeenCalledWith('cls_01', {
        name: 'Aarav Mehta',
        phone_e164: '+919876543210',
      });
    });
  });

  it('handles network failures gracefully with a retry UI and allows retrying failed SMS notifications', async () => {
    const user = userEvent.setup();
    const failedSms = {
      id: 'sms_fail_01',
      waitlist_entry_id: 'wl_01',
      to_phone: '+14155550111',
      message: 'Spot open in Reformer Pilates 101.',
      status: 'failed' as const,
      attempts: 1,
      sent_at: null,
      error: 'Twilio mock 502: Upstream carrier timeout',
    };

    let shouldFailList = true;
    const mockApi = createWorkingMockApi();
    mockApi.listClasses = vi.fn().mockImplementation(() => {
      if (shouldFailList) {
        shouldFailList = false;
        return Promise.reject(new Error('503 SERVICE_UNAVAILABLE: Network timeout'));
      }
      return Promise.resolve([SAMPLE_CLASS]);
    });
    mockApi.notifyNextInLine = vi.fn().mockResolvedValue({
      entry: {
        id: 'wl_01',
        class_id: 'cls_01',
        student_id: 'stu_01',
        position: 1,
        status: 'notified' as const,
        joined_at: '2026-11-29T10:00:00Z',
      },
      notification: failedSms,
    });
    mockApi.listNotifications = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([failedSms])
      .mockResolvedValue([
        {
          ...failedSms,
          status: 'sent' as const,
          attempts: 2,
          sent_at: '2026-11-29T12:10:00Z',
          error: null,
        },
      ]);
    mockApi.retrySmsNotification = vi.fn().mockResolvedValue({
      ...failedSms,
      status: 'sent' as const,
      attempts: 2,
      sent_at: '2026-11-29T12:10:00Z',
      error: null,
    });

    render(<App api={mockApi} />);

    // Initial network error shows retry message instead of crashing
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/retry|failed|network/i);
    await user.click(screen.getByRole('button', { name: /retry/i }));

    // Recovers after retry
    await user.click(await screen.findByRole('button', { name: /Reformer Pilates 101/i }));

    // Trigger notify-next which results in a failed SMS
    await user.click(screen.getByRole('button', { name: /notify next/i }));

    const logSection = screen.getByRole('region', { name: /notification log/i });
    expect(await within(logSection).findByText(/failed/i)).toBeInTheDocument();

    // Retry failed SMS
    const retrySmsBtn = within(logSection).getByRole('button', { name: /retry sms/i });
    await user.click(retrySmsBtn);

    expect(mockApi.retrySmsNotification).toHaveBeenCalledWith('sms_fail_01');
    await waitFor(() => {
      expect(within(logSection).getByText(/sent/i)).toBeInTheDocument();
    });
  });

  it('sanitizes XSS payloads like <script>alert(1)</script> before storing in state', async () => {
    const user = userEvent.setup();
    const mockApi = createWorkingMockApi();

    render(<App api={mockApi} />);
    await user.click(await screen.findByRole('button', { name: /Reformer Pilates 101/i }));

    const nameInput = screen.getByLabelText(/student name/i);
    const phoneInput = screen.getByLabelText(/phone/i);

    // Pure XSS payload sanitizes to empty and is not stored
    await user.type(nameInput, '<script>alert(1)</script>');
    await user.type(phoneInput, '+14155550199');
    await user.click(screen.getByRole('button', { name: /add to waitlist/i }));
    expect(mockApi.addStudentToWaitlist).not.toHaveBeenCalled();

    // Mixed XSS payload strips dangerous tags before storing in state
    await user.clear(nameInput);
    await user.type(nameInput, '<script>alert(1)</script>Taylor');
    await user.click(screen.getByRole('button', { name: /add to waitlist/i }));

    await waitFor(() => {
      expect(mockApi.addStudentToWaitlist).toHaveBeenCalled();
    });

    const submittedPayload = mockApi.addStudentToWaitlist.mock.calls[0]?.[1] as {
      name: string;
      phone_e164: string;
    };
    expect(submittedPayload.name).not.toContain('<script>');
    expect(submittedPayload.name).not.toContain('</script>');
    expect(submittedPayload.name).toContain('Taylor');
    expect(document.querySelectorAll('script').length).toBe(0);
  });

  it('logs telemetry message to console.log after each primary action', async () => {
    const user = userEvent.setup();
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const mockApi = createWorkingMockApi();

    render(<App api={mockApi} />);
    await user.click(await screen.findByRole('button', { name: /Reformer Pilates 101/i }));

    // Primary action 1: Add student
    await user.type(screen.getByLabelText(/student name/i), 'Chris Kim');
    await user.type(screen.getByLabelText(/phone/i), '+14155550122');
    await user.click(screen.getByRole('button', { name: /add to waitlist/i }));

    await waitFor(() => {
      expect(consoleSpy).toHaveBeenCalledWith(
        '[Analytics] User interacted with Class Waitlist SMS Notification Job (Twilio Mock)',
      );
    });

    consoleSpy.mockClear();

    // Primary action 2: Notify next
    await user.click(screen.getByRole('button', { name: /notify next/i }));
    await waitFor(() => {
      expect(consoleSpy).toHaveBeenCalledWith(
        '[Analytics] User interacted with Class Waitlist SMS Notification Job (Twilio Mock)',
      );
    });
  });

  it('ensures all buttons and inputs have accessible labels and are keyboard navigable', async () => {
    const user = userEvent.setup();
    const mockApi = createWorkingMockApi();

    render(<App api={mockApi} />);
    await user.click(await screen.findByRole('button', { name: /Reformer Pilates 101/i }));

    // Every button has an accessible name
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button).toHaveAccessibleName();
    }

    // Every input/textbox has an accessible label
    const textboxes = screen.getAllByRole('textbox');
    expect(textboxes.length).toBeGreaterThanOrEqual(3); // search, student name, phone
    for (const textbox of textboxes) {
      expect(textbox).toHaveAccessibleName();
    }

    // Keyboard reachability via Tab
    const searchInput = screen.getByLabelText(/search classes/i);
    searchInput.focus();
    expect(searchInput).toHaveFocus();

    await user.tab();
    expect(document.activeElement).not.toBe(document.body);
  });
});
