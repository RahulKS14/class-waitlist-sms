export type WaitlistStatus = 'waiting' | 'notified' | 'enrolled' | 'expired';

export type SmsStatus = 'queued' | 'sent' | 'failed';

export interface ClassItem {
  id: string;
  name: string;
  instructor: string;
  start_time: string;
  capacity: number;
  enrolled_count: number;
}

export interface ClassSummary extends ClassItem {
  waiting_count: number;
}

export interface Student {
  id: string;
  name: string;
  phone_e164: string;
  created_at: string;
}

export interface WaitlistEntry {
  id: string;
  class_id: string;
  student_id: string;
  position: number;
  status: WaitlistStatus;
  joined_at: string;
}

export interface WaitlistEntryWithStudent extends WaitlistEntry {
  student: Student;
}

export interface SmsNotification {
  id: string;
  waitlist_entry_id: string;
  to_phone: string;
  message: string;
  status: SmsStatus;
  attempts: number;
  sent_at: string | null;
  error: string | null;
}

export interface ClassWaitlistResponse {
  class: ClassItem;
  entries: WaitlistEntryWithStudent[];
}

export interface AddWaitlistStudentPayload {
  name: string;
  phone_e164: string;
}

export interface NotifyNextOptions {
  simulate_failure?: boolean;
  custom_message?: string;
}

export interface NotifyNextResponse {
  entry: WaitlistEntry;
  notification: SmsNotification;
}

export interface RemoveWaitlistResponse {
  removed_id: string;
  class_id: string;
}

export interface WaitlistApi {
  listClasses: (search?: string) => Promise<ClassSummary[]>;
  getClassWaitlist: (classId: string) => Promise<ClassWaitlistResponse>;
  addStudentToWaitlist: (
    classId: string,
    payload: AddWaitlistStudentPayload,
  ) => Promise<WaitlistEntryWithStudent>;
  removeFromWaitlist: (entryId: string) => Promise<RemoveWaitlistResponse>;
  notifyNextInLine: (
    classId: string,
    options?: NotifyNextOptions,
  ) => Promise<NotifyNextResponse>;
  listNotifications: (classId?: string) => Promise<SmsNotification[]>;
  retrySmsNotification: (
    notificationId: string,
    options?: { simulate_failure?: boolean },
  ) => Promise<SmsNotification>;
}
