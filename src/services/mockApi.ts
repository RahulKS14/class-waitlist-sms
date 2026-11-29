import type {
  AddWaitlistStudentPayload,
  ClassItem,
  ClassSummary,
  ClassWaitlistResponse,
  NotifyNextOptions,
  NotifyNextResponse,
  RemoveWaitlistResponse,
  SmsNotification,
  Student,
  WaitlistApi,
  WaitlistEntry,
  WaitlistEntryWithStudent,
} from '../types/waitlist';
import { sanitizeTextInput } from '../utils/sanitize';
import { validateStudentForm } from '../utils/validation';
import { sendSms } from './mockTwilio';

const STORAGE_KEY = 'class_waitlist_sms_db_v1';

interface MockDatabase {
  classes: ClassItem[];
  students: Student[];
  waitlist_entries: WaitlistEntry[];
  sms_notifications: SmsNotification[];
}

export interface MockApiOptions {
  minDelayMs?: number;
  maxDelayMs?: number;
  failureRate?: number;
  shouldSimulateFailure?: () => boolean;
}

function createSeedDatabase(): MockDatabase {
  return {
    classes: [
      {
        id: 'cls_01',
        name: 'Morning Strength & Conditioning',
        instructor: 'Alex Rivera',
        start_time: '2026-12-01T14:00:00Z',
        capacity: 12,
        enrolled_count: 11,
      },
      {
        id: 'cls_02',
        name: 'Reformer Pilates 101',
        instructor: 'Elena Vance',
        start_time: '2026-12-01T16:30:00Z',
        capacity: 8,
        enrolled_count: 7,
      },
      {
        id: 'cls_03',
        name: 'Evening Mobility & Recovery',
        instructor: 'Samira Khan',
        start_time: '2026-12-01T18:30:00Z',
        capacity: 15,
        enrolled_count: 14,
      },
    ],
    students: [
      {
        id: 'stu_01',
        name: 'Jordan Lee',
        phone_e164: '+14155550101',
        created_at: '2026-11-29T09:15:00Z',
      },
      {
        id: 'stu_02',
        name: 'Maya Patel',
        phone_e164: '+14155550102',
        created_at: '2026-11-29T09:30:00Z',
      },
      {
        id: 'stu_03',
        name: 'Marcus Chen',
        phone_e164: '+14155550103',
        created_at: '2026-11-29T10:00:00Z',
      },
    ],
    waitlist_entries: [
      {
        id: 'wl_01',
        class_id: 'cls_01',
        student_id: 'stu_01',
        position: 1,
        status: 'waiting',
        joined_at: '2026-11-29T09:15:00Z',
      },
      {
        id: 'wl_02',
        class_id: 'cls_01',
        student_id: 'stu_02',
        position: 2,
        status: 'waiting',
        joined_at: '2026-11-29T09:30:00Z',
      },
      {
        id: 'wl_03',
        class_id: 'cls_02',
        student_id: 'stu_03',
        position: 1,
        status: 'notified',
        joined_at: '2026-11-29T10:00:00Z',
      },
    ],
    sms_notifications: [
      {
        id: 'sms_01',
        waitlist_entry_id: 'wl_03',
        to_phone: '+14155550103',
        message:
          'Spot open in Reformer Pilates 101 (2026-12-01T16:30:00Z). Reply CONFIRM to claim your seat.',
        status: 'failed',
        attempts: 1,
        sent_at: null,
        error: 'Twilio Mock 502: Simulated upstream carrier delivery failure.',
      },
    ],
  };
}

function readDatabase(): MockDatabase {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedDatabase();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<MockDatabase>;
    if (
      Array.isArray(parsed.classes) &&
      Array.isArray(parsed.students) &&
      Array.isArray(parsed.waitlist_entries) &&
      Array.isArray(parsed.sms_notifications)
    ) {
      return {
        classes: parsed.classes,
        students: parsed.students,
        waitlist_entries: parsed.waitlist_entries,
        sms_notifications: parsed.sms_notifications,
      };
    }
  } catch {
    // Fall back to fresh seed if localStorage is corrupted or unavailable
  }

  const seed = createSeedDatabase();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
  return seed;
}

function writeDatabase(db: MockDatabase): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function createMockApi(options: MockApiOptions = {}): WaitlistApi {
  const minDelayMs = options.minDelayMs ?? 1000;
  const maxDelayMs = options.maxDelayMs ?? 2000;
  const failureRate = options.failureRate ?? 0;

  async function simulateNetwork(): Promise<void> {
    const span = Math.max(0, maxDelayMs - minDelayMs);
    const delay = minDelayMs + Math.floor(Math.random() * (span + 1));
    await wait(delay);

    const forceFail = options.shouldSimulateFailure?.() ?? false;
    if (forceFail || (failureRate > 0 && Math.random() < failureRate)) {
      throw new Error(
        '503 SERVICE_UNAVAILABLE: Spotty 3G connection interrupted the request. Please retry.',
      );
    }
  }

  return {
    async listClasses(search?: string): Promise<ClassSummary[]> {
      await simulateNetwork();
      const db = readDatabase();
      const query = sanitizeTextInput(search ?? '').toLowerCase();

      return db.classes
        .filter((cls) => {
          if (!query) return true;
          return (
            cls.name.toLowerCase().includes(query) ||
            cls.instructor.toLowerCase().includes(query)
          );
        })
        .map((cls) => ({
          ...cls,
          waiting_count: db.waitlist_entries.filter(
            (entry) => entry.class_id === cls.id && entry.status === 'waiting',
          ).length,
        }));
    },

    async getClassWaitlist(classId: string): Promise<ClassWaitlistResponse> {
      await simulateNetwork();
      const db = readDatabase();
      const targetClass = db.classes.find((cls) => cls.id === classId);
      if (!targetClass) {
        throw new Error('404 NOT_FOUND: Class not found.');
      }

      const studentById = new Map<string, Student>(
        db.students.map((student) => [student.id, student]),
      );

      const entries: WaitlistEntryWithStudent[] = db.waitlist_entries
        .filter((entry) => entry.class_id === classId)
        .sort((a, b) => a.position - b.position)
        .map((entry) => {
          const student = studentById.get(entry.student_id) ?? {
            id: entry.student_id,
            name: 'Unknown Student',
            phone_e164: '+10000000000',
            created_at: entry.joined_at,
          };
          return {
            ...entry,
            student,
          };
        });

      return {
        class: { ...targetClass },
        entries,
      };
    },

    async addStudentToWaitlist(
      classId: string,
      payload: AddWaitlistStudentPayload,
    ): Promise<WaitlistEntryWithStudent> {
      await simulateNetwork();
      const db = readDatabase();
      const targetClass = db.classes.find((cls) => cls.id === classId);
      if (!targetClass) {
        throw new Error('404 NOT_FOUND: Class not found.');
      }

      const validation = validateStudentForm(payload.name, payload.phone_e164);
      if (!validation.isValid) {
        throw new Error(
          `400 BAD_REQUEST: ${validation.errors.name ?? validation.errors.phone_e164 ?? 'Invalid input.'}`,
        );
      }

      let student = db.students.find(
        (s) => s.phone_e164 === validation.sanitizedPhone,
      );
      const now = new Date().toISOString();

      if (!student) {
        student = {
          id: generateId('stu'),
          name: validation.sanitizedName,
          phone_e164: validation.sanitizedPhone,
          created_at: now,
        };
        db.students.push(student);
      } else {
        student.name = validation.sanitizedName;
      }

      const duplicate = db.waitlist_entries.find(
        (entry) =>
          entry.class_id === classId &&
          entry.student_id === student.id &&
          (entry.status === 'waiting' || entry.status === 'notified'),
      );
      if (duplicate) {
        throw new Error(
          '409 CONFLICT: This phone number is already active on this class waitlist.',
        );
      }

      const classEntries = db.waitlist_entries.filter(
        (entry) => entry.class_id === classId,
      );
      const nextPosition =
        classEntries.reduce((max, entry) => Math.max(max, entry.position), 0) + 1;

      const newEntry: WaitlistEntry = {
        id: generateId('wl'),
        class_id: classId,
        student_id: student.id,
        position: nextPosition,
        status: 'waiting',
        joined_at: now,
      };

      db.waitlist_entries.push(newEntry);
      writeDatabase(db);

      return {
        ...newEntry,
        student: { ...student },
      };
    },

    async removeFromWaitlist(entryId: string): Promise<RemoveWaitlistResponse> {
      await simulateNetwork();
      const db = readDatabase();
      const targetIndex = db.waitlist_entries.findIndex((e) => e.id === entryId);
      if (targetIndex === -1) {
        throw new Error('404 NOT_FOUND: Waitlist entry not found.');
      }

      const removed = db.waitlist_entries[targetIndex];
      if (!removed) {
        throw new Error('404 NOT_FOUND: Waitlist entry not found.');
      }

      db.waitlist_entries.splice(targetIndex, 1);

      let positionCounter = 1;
      db.waitlist_entries
        .filter((e) => e.class_id === removed.class_id)
        .sort((a, b) => a.position - b.position)
        .forEach((entry) => {
          entry.position = positionCounter;
          positionCounter += 1;
        });

      writeDatabase(db);

      return {
        removed_id: removed.id,
        class_id: removed.class_id,
      };
    },

    async notifyNextInLine(
      classId: string,
      notifyOptions?: NotifyNextOptions,
    ): Promise<NotifyNextResponse> {
      await simulateNetwork();
      const db = readDatabase();
      const targetClass = db.classes.find((cls) => cls.id === classId);
      if (!targetClass) {
        throw new Error('404 NOT_FOUND: Class not found.');
      }

      if (targetClass.enrolled_count >= targetClass.capacity) {
        throw new Error(
          '409 CONFLICT: No open seats available in this class.',
        );
      }

      const nextEntry = db.waitlist_entries
        .filter((e) => e.class_id === classId && e.status === 'waiting')
        .sort((a, b) => a.position - b.position)[0];

      if (!nextEntry) {
        throw new Error(
          '409 CONFLICT: No waiting students in line for this class.',
        );
      }

      const student = db.students.find((s) => s.id === nextEntry.student_id);
      if (!student) {
        throw new Error('404 NOT_FOUND: Student record not found.');
      }

      const smsMessage = sanitizeTextInput(
        notifyOptions?.custom_message ??
          `Spot open in ${targetClass.name} (${targetClass.start_time}). Reply CONFIRM to claim your seat.`,
      );

      const twilioResult = sendSms({
        to: student.phone_e164,
        body: smsMessage,
        simulateFailure: notifyOptions?.simulate_failure,
      });

      nextEntry.status = 'notified';

      const notification: SmsNotification = {
        id: generateId('sms'),
        waitlist_entry_id: nextEntry.id,
        to_phone: student.phone_e164,
        message: smsMessage,
        status: twilioResult.success ? 'sent' : 'failed',
        attempts: 1,
        sent_at: twilioResult.sentAt,
        error: twilioResult.error,
      };

      db.sms_notifications.unshift(notification);
      writeDatabase(db);

      return {
        entry: { ...nextEntry },
        notification: { ...notification },
      };
    },

    async listNotifications(classId?: string): Promise<SmsNotification[]> {
      await simulateNetwork();
      const db = readDatabase();

      if (!classId) {
        return db.sms_notifications.map((n) => ({ ...n }));
      }

      const entryIdsForClass = new Set(
        db.waitlist_entries
          .filter((e) => e.class_id === classId)
          .map((e) => e.id),
      );

      return db.sms_notifications
        .filter((n) => entryIdsForClass.has(n.waitlist_entry_id))
        .map((n) => ({ ...n }));
    },

    async retrySmsNotification(
      notificationId: string,
      retryOptions?: { simulate_failure?: boolean },
    ): Promise<SmsNotification> {
      await simulateNetwork();
      const db = readDatabase();
      const target = db.sms_notifications.find((n) => n.id === notificationId);
      if (!target) {
        throw new Error('404 NOT_FOUND: Notification record not found.');
      }

      if (target.status !== 'failed') {
        throw new Error(
          '409 CONFLICT: Only failed SMS notifications can be retried.',
        );
      }

      const twilioResult = sendSms({
        to: target.to_phone,
        body: target.message,
        simulateFailure: retryOptions?.simulate_failure,
      });

      target.attempts += 1;
      target.status = twilioResult.success ? 'sent' : 'failed';
      target.sent_at = twilioResult.sentAt;
      target.error = twilioResult.error;

      writeDatabase(db);
      return { ...target };
    },
  };
}

export const defaultMockApi: WaitlistApi = createMockApi();
