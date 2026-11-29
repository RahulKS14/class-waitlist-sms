import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { WaitlistEntryWithStudent } from './types/waitlist';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Class Waitlist SMS Notification Job — Happy Path, Empty States & 3G Loading', () => {
  it('renders application title', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', {
        name: /Class Waitlist SMS Notification Job \(Twilio Mock\)/i,
      }),
    ).toBeInTheDocument();
  });

  it('shows a visible loading indicator (role="status", aria-live) during 1-2s simulated 3G delay on default load', async () => {
    const start = Date.now();
    render(<App />);

    const loadingStatus = screen.getByRole('status');
    expect(loadingStatus).toBeVisible();
    expect(loadingStatus).toHaveAttribute('aria-live');

    // Wait for default seeded classes to finish loading (1-2s 3G delay)
    await waitFor(
      () => {
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
      },
      { timeout: 5000 },
    );

    const elapsed = Date.now() - start;
    expect(elapsed).toBeGreaterThanOrEqual(950);
  }, 10000);

  it('shows visible role="status" aria-live loading indicator during every async call', async () => {
    const user = userEvent.setup();
    const classesDeferred = createDeferred<
      Array<{
        id: string;
        name: string;
        instructor: string;
        start_time: string;
        capacity: number;
        enrolled_count: number;
        waiting_count: number;
      }>
    >();
    const waitlistDeferred = createDeferred<{
      class: {
        id: string;
        name: string;
        instructor: string;
        start_time: string;
        capacity: number;
        enrolled_count: number;
      };
      entries: Array<{
        id: string;
        class_id: string;
        student_id: string;
        position: number;
        status: 'waiting' | 'notified' | 'enrolled' | 'expired';
        joined_at: string;
        student: {
          id: string;
          name: string;
          phone_e164: string;
          created_at: string;
        };
      }>;
    }>();

    const mockApi = {
      listClasses: vi.fn().mockReturnValue(classesDeferred.promise),
      getClassWaitlist: vi.fn().mockReturnValue(waitlistDeferred.promise),
      addStudentToWaitlist: vi.fn(),
      removeFromWaitlist: vi.fn(),
      notifyNextInLine: vi.fn(),
      listNotifications: vi.fn().mockResolvedValue([]),
      retrySmsNotification: vi.fn(),
    };

    render(<App api={mockApi} />);

    const initialLoader = screen.getByRole('status');
    expect(initialLoader).toBeVisible();
    expect(initialLoader).toHaveAttribute('aria-live');

    classesDeferred.resolve([
      {
        id: 'cls_01',
        name: 'Morning Strength & Conditioning',
        instructor: 'Alex Rivera',
        start_time: '2026-12-01T14:00:00Z',
        capacity: 12,
        enrolled_count: 11,
        waiting_count: 1,
      },
    ]);

    const classBtn = await screen.findByRole('button', {
      name: /Morning Strength & Conditioning/i,
    });
    await user.click(classBtn);

    const waitlistLoader = screen.getByRole('status');
    expect(waitlistLoader).toBeVisible();
    expect(waitlistLoader).toHaveAttribute('aria-live');

    waitlistDeferred.resolve({
      class: {
        id: 'cls_01',
        name: 'Morning Strength & Conditioning',
        instructor: 'Alex Rivera',
        start_time: '2026-12-01T14:00:00Z',
        capacity: 12,
        enrolled_count: 11,
      },
      entries: [],
    });

    await waitFor(() => {
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  });

  it('completes happy path: view classes, view waitlist, add student, and trigger notify next (mock Twilio)', async () => {
    const user = userEvent.setup();

    const classes = [
      {
        id: 'cls_01',
        name: 'Morning Strength & Conditioning',
        instructor: 'Alex Rivera',
        start_time: '2026-12-01T14:00:00Z',
        capacity: 12,
        enrolled_count: 11,
        waiting_count: 1,
      },
    ];

    const entries: WaitlistEntryWithStudent[] = [
      {
        id: 'wl_01',
        class_id: 'cls_01',
        student_id: 'stu_01',
        position: 1,
        status: 'waiting',
        joined_at: '2026-11-29T10:15:00Z',
        student: {
          id: 'stu_01',
          name: 'Jordan Lee',
          phone_e164: '+14155550101',
          created_at: '2026-11-29T10:15:00Z',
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

    const firstClass = classes[0];
    if (!firstClass) {
      throw new Error('Missing seeded test class');
    }

    const mockApi = {
      listClasses: vi.fn().mockImplementation(() => Promise.resolve([...classes])),
      getClassWaitlist: vi.fn().mockImplementation(() =>
        Promise.resolve({
          class: firstClass,
          entries: entries.map((e) => ({ ...e })),
        }),
      ),
      addStudentToWaitlist: vi
        .fn()
        .mockImplementation((_classId: string, payload: { name: string; phone_e164: string }) => {
          const newEntry = {
            id: 'wl_02',
            class_id: 'cls_01',
            student_id: 'stu_02',
            position: 2,
            status: 'waiting' as const,
            joined_at: '2026-11-29T11:00:00Z',
            student: {
              id: 'stu_02',
              name: payload.name,
              phone_e164: payload.phone_e164,
              created_at: '2026-11-29T11:00:00Z',
            },
          };
          entries.push(newEntry);
          return Promise.resolve(newEntry);
        }),
      removeFromWaitlist: vi.fn(),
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
          to_phone: '+14155550101',
          message: 'Spot open in Morning Strength & Conditioning.',
          status: 'sent' as const,
          attempts: 1,
          sent_at: '2026-11-29T11:05:00Z',
          error: null,
        };
        notifications.push(sms);
        return Promise.resolve({ entry: updatedEntry, notification: sms });
      }),
      listNotifications: vi.fn().mockImplementation(() => Promise.resolve([...notifications])),
      retrySmsNotification: vi.fn(),
    };

    render(<App api={mockApi} />);

    // 1. View classes
    const classButton = await screen.findByRole('button', {
      name: /Morning Strength & Conditioning/i,
    });
    expect(classButton).toBeInTheDocument();
    expect(screen.getByText(/Alex Rivera/i)).toBeInTheDocument();

    // 2. View waitlist
    await user.click(classButton);
    expect(await screen.findByText('Jordan Lee')).toBeInTheDocument();
    expect(screen.getByText('+14155550101')).toBeInTheDocument();

    // 3. Add student
    const nameInput = screen.getByLabelText(/student name/i);
    const phoneInput = screen.getByLabelText(/phone/i);
    await user.type(nameInput, 'Priya Sharma');
    await user.type(phoneInput, '+919876543210');
    await user.click(screen.getByRole('button', { name: /add to waitlist/i }));

    expect(mockApi.addStudentToWaitlist).toHaveBeenCalledWith('cls_01', {
      name: 'Priya Sharma',
      phone_e164: '+919876543210',
    });
    expect(await screen.findByText('Priya Sharma')).toBeInTheDocument();

    // 4. Trigger "notify next" job -> calls mock Twilio service and marks entry as notified
    const notifyBtn = screen.getByRole('button', { name: /notify next/i });
    await user.click(notifyBtn);

    expect(mockApi.notifyNextInLine).toHaveBeenCalledWith('cls_01');
    const waitlistSection = screen.getByRole('region', { name: /waitlist/i });
    await waitFor(() => {
      expect(within(waitlistSection).getByText(/notified/i)).toBeInTheDocument();
    });

    const logSection = screen.getByRole('region', { name: /notification log/i });
    expect(within(logSection).getByText('+14155550101')).toBeInTheDocument();
    expect(within(logSection).getByText(/sent/i)).toBeInTheDocument();
  });

  it('shows "No data found" for empty class list, empty waitlist, and no search results', async () => {
    const user = userEvent.setup();

    // Empty class list
    const emptyApi = {
      listClasses: vi.fn().mockResolvedValue([]),
      getClassWaitlist: vi.fn(),
      addStudentToWaitlist: vi.fn(),
      removeFromWaitlist: vi.fn(),
      notifyNextInLine: vi.fn(),
      listNotifications: vi.fn().mockResolvedValue([]),
      retrySmsNotification: vi.fn(),
    };

    const { unmount } = render(<App api={emptyApi} />);
    expect(await screen.findByText(/no data found/i)).toBeInTheDocument();
    unmount();

    // Empty waitlist + no search results
    const seededApi = {
      listClasses: vi.fn().mockResolvedValue([
        {
          id: 'cls_empty',
          name: 'Evening Mobility',
          instructor: 'Sam Patel',
          start_time: '2026-12-01T18:00:00Z',
          capacity: 10,
          enrolled_count: 9,
          waiting_count: 0,
        },
      ]),
      getClassWaitlist: vi.fn().mockResolvedValue({
        class: {
          id: 'cls_empty',
          name: 'Evening Mobility',
          instructor: 'Sam Patel',
          start_time: '2026-12-01T18:00:00Z',
          capacity: 10,
          enrolled_count: 9,
        },
        entries: [],
      }),
      addStudentToWaitlist: vi.fn(),
      removeFromWaitlist: vi.fn(),
      notifyNextInLine: vi.fn(),
      listNotifications: vi.fn().mockResolvedValue([]),
      retrySmsNotification: vi.fn(),
    };

    render(<App api={seededApi} />);

    // Click class with empty waitlist
    await user.click(await screen.findByRole('button', { name: /Evening Mobility/i }));
    const waitlistSection = screen.getByRole('region', { name: /waitlist/i });
    expect(await within(waitlistSection).findByText(/no data found/i)).toBeInTheDocument();

    // Search classes with no match
    const searchInput = screen.getByLabelText(/search classes/i);
    await user.type(searchInput, 'ZZZZ_NO_MATCH');
    const classesSection = screen.getByRole('region', { name: /classes/i });
    expect(within(classesSection).getByText(/no data found/i)).toBeInTheDocument();
  });
});
