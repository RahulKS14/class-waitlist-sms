# Architecture — Class Waitlist SMS Notification Job (Twilio Mock)

## Overview

This document defines the relational data model and REST-style API contracts for the **Class Waitlist SMS Notification Job (Twilio Mock)** application. It serves as the architectural blueprint prior to test-driven implementation.

### Architectural & Non-Functional Guardrails (per TRD)

- **Input Sanitization & Validation:** All free-text inputs (`name`, `instructor`, `message`) are sanitized against XSS before state persistence or rendering. Phone numbers must conform to E.164 (`^\+[1-9]\d{1,14}$`).
- **Spotty Connectivity / Slow 3G Resilience:** All asynchronous operations expose deterministic loading states, timeouts/error states, and idempotent retry handling for failed SMS deliveries.
- **Accessibility & Design System:** Strict monochromatic corporate palette (black, white, neutral grays; red `#b91c1c` / `#dc2626` reserved strictly for invalid field error highlights per TRD unhappy-path spec), 16px/32px spacing rhythm, semantic landmarks, keyboard navigation, and complete ARIA labeling.
- **Telemetry Simulation:** Primary user actions emit a simulated analytics log:
  `[Analytics] User interacted with Class Waitlist SMS Notification Job (Twilio Mock)`

---

## Database Schema / ERD

```mermaid
erDiagram
    classes ||--o{ waitlist_entries : "has"
    students ||--o{ waitlist_entries : "joins"
    waitlist_entries ||--o{ sms_notifications : "triggers"

    classes {
        string id PK "UUID"
        string name "Class title (e.g., Reformer Pilates 101)"
        string instructor "Instructor display name"
        datetime start_time "ISO-8601 UTC timestamp"
        int capacity "Max enrolled seats (>= 1)"
        int enrolled_count "Current enrolled count (0..capacity)"
    }

    students {
        string id PK "UUID"
        string name "Sanitized full name"
        string phone_e164 UK "E.164 phone (e.g., +14155552671)"
        datetime created_at "ISO-8601 UTC timestamp"
    }

    waitlist_entries {
        string id PK "UUID"
        string class_id FK "References classes.id"
        string student_id FK "References students.id"
        int position "1-based FIFO queue order per class"
        string status "waiting | notified | enrolled | expired"
        datetime joined_at "ISO-8601 UTC timestamp"
    }

    sms_notifications {
        string id PK "UUID"
        string waitlist_entry_id FK "References waitlist_entries.id"
        string to_phone "Snapshot of student phone_e164"
        string message "Rendered SMS payload"
        string status "queued | sent | failed"
        int attempts "Delivery attempt counter (>= 1)"
        datetime sent_at "ISO-8601 UTC timestamp, nullable"
        string error "Failure reason if failed, nullable"
    }
```

### Schema Notes & Invariants

1. **`classes`**
   - `enrolled_count` must satisfy `0 <= enrolled_count <= capacity`.
   - Open seats exist when `capacity - enrolled_count > 0`.
2. **`students`**
   - `phone_e164` is unique and validated against `^\+[1-9]\d{1,14}$`.
3. **`waitlist_entries`**
   - `(class_id, student_id)` is unique among active entries (`waiting`, `notified`) to prevent duplicate queueing in the same class.
   - `position` is monotonically ordered per `class_id` and compacted when entries are removed or resolved.
   - `status` transitions:
     - `waiting` -> `notified` (when "notify next in line" job selects the lowest-position `waiting` entry)
     - `notified` -> `enrolled` | `expired`
     - Any active entry may be removed (`DELETE`).
4. **`sms_notifications`**
   - Created whenever the notification job dispatches a Twilio Mock SMS for a `waitlist_entry_id`.
   - `status` starts as `queued`, transitions to `sent` (with `sent_at` populated and `error: null`) or `failed` (with `error` populated and `sent_at: null`).
   - Retrying increments `attempts` and re-evaluates `status`.

---

## API Contracts

Base prefix: `/api/v1` (implemented via an in-browser/mock service layer simulating network latency and transient failures).

All error responses share a consistent envelope:

```json
{
  "error": {
    "code": "STRING_ERROR_CODE",
    "message": "Human-readable description",
    "fieldErrors": {
      "fieldName": "Validation message"
    }
  }
}
```

---

### 1. List Classes

- **Method & Path:** `GET /api/v1/classes`
- **Query Parameters (optional):**
  - `search` (`string`) — case-insensitive filter on `name` or `instructor`
- **Request Body:** None
- **Response (`200 OK`):**
  ```json
  {
    "classes": [
      {
        "id": "cls_01",
        "name": "Morning Strength & Conditioning",
        "instructor": "Alex Rivera",
        "start_time": "2026-12-01T14:00:00Z",
        "capacity": 12,
        "enrolled_count": 11,
        "waiting_count": 3
      }
    ]
  }
  ```
- **Error Codes:**
  - `503 SERVICE_UNAVAILABLE` — simulated network / slow-connection failure (`NETWORK_TIMEOUT`)

---

### 2. Get Class Waitlist

- **Method & Path:** `GET /api/v1/classes/:classId/waitlist`
- **Query Parameters (optional):**
  - `status` (`waiting | notified | enrolled | expired`) — optional status filter
- **Request Body:** None
- **Response (`200 OK`):**
  ```json
  {
    "class": {
      "id": "cls_01",
      "name": "Morning Strength & Conditioning",
      "instructor": "Alex Rivera",
      "start_time": "2026-12-01T14:00:00Z",
      "capacity": 12,
      "enrolled_count": 11
    },
    "entries": [
      {
        "id": "wl_01",
        "class_id": "cls_01",
        "student_id": "stu_01",
        "position": 1,
        "status": "waiting",
        "joined_at": "2026-11-29T10:15:00Z",
        "student": {
          "id": "stu_01",
          "name": "Jordan Lee",
          "phone_e164": "+14155550101",
          "created_at": "2026-11-29T10:15:00Z"
        }
      }
    ]
  }
  ```
- **Error Codes:**
  - `404 NOT_FOUND` — `CLASS_NOT_FOUND` when `:classId` does not exist
  - `503 SERVICE_UNAVAILABLE` — `NETWORK_TIMEOUT`

---

### 3. Add Student to Waitlist

- **Method & Path:** `POST /api/v1/classes/:classId/waitlist`
- **Request Body:**
  ```json
  {
    "name": "Jordan Lee",
    "phone_e164": "+14155550101"
  }
  ```
- **Validation Rules:**
  - `name`: required, non-empty after trimming & XSS sanitization (max 100 chars)
  - `phone_e164`: required, valid E.164 (`^\+[1-9]\d{1,14}$`)
- **Response (`201 Created`):**
  ```json
  {
    "entry": {
      "id": "wl_04",
      "class_id": "cls_01",
      "student_id": "stu_04",
      "position": 4,
      "status": "waiting",
      "joined_at": "2026-11-29T11:00:00Z",
      "student": {
        "id": "stu_04",
        "name": "Jordan Lee",
        "phone_e164": "+14155550101",
        "created_at": "2026-11-29T11:00:00Z"
      }
    }
  }
  ```
- **Error Codes:**
  - `400 BAD_REQUEST` — `VALIDATION_ERROR` (missing/malformed `name` or `phone_e164`, returns `fieldErrors`)
  - `404 NOT_FOUND` — `CLASS_NOT_FOUND`
  - `409 CONFLICT` — `DUPLICATE_WAITLIST_ENTRY` (student phone already `waiting` or `notified` in this class)
  - `503 SERVICE_UNAVAILABLE` — `NETWORK_TIMEOUT`

---

### 4. Remove from Waitlist

- **Method & Path:** `DELETE /api/v1/waitlist/:entryId`
- **Request Body:** None
- **Behavior:** Removes the waitlist entry and compacts `position` values (`1..N`) for remaining entries in that class.
- **Response (`200 OK`):**
  ```json
  {
    "removed_id": "wl_04",
    "class_id": "cls_01"
  }
  ```
- **Error Codes:**
  - `404 NOT_FOUND` — `WAITLIST_ENTRY_NOT_FOUND`
  - `503 SERVICE_UNAVAILABLE` — `NETWORK_TIMEOUT`

---

### 5. Trigger "Notify Next in Line" Job

- **Method & Path:** `POST /api/v1/classes/:classId/notify-next`
- **Request Body (optional):**
  ```json
  {
    "simulate_failure": false,
    "custom_message": "Optional override message"
  }
  ```
- **Behavior:**
  1. Verifies the class has an open seat (`enrolled_count < capacity`) unless overridden by staff workflow rules, or selects the lowest-`position` entry with `status = "waiting"`.
  2. Updates that entry's `status` to `"notified"`.
  3. Creates an `sms_notifications` record (Twilio Mock dispatch), transitioning `queued` -> `sent` (or `failed` if simulated Twilio error / bad connectivity occurs).
- **Response (`200 OK`):**
  ```json
  {
    "entry": {
      "id": "wl_01",
      "class_id": "cls_01",
      "student_id": "stu_01",
      "position": 1,
      "status": "notified",
      "joined_at": "2026-11-29T10:15:00Z"
    },
    "notification": {
      "id": "sms_01",
      "waitlist_entry_id": "wl_01",
      "to_phone": "+14155550101",
      "message": "Spot open in Morning Strength & Conditioning (2026-12-01T14:00:00Z). Reply CONFIRM to claim your seat.",
      "status": "sent",
      "attempts": 1,
      "sent_at": "2026-11-29T11:05:00Z",
      "error": null
    }
  }
  ```
- **Error Codes:**
  - `404 NOT_FOUND` — `CLASS_NOT_FOUND`
  - `409 CONFLICT` — `NO_OPEN_SEATS` (when `enrolled_count >= capacity`) or `NO_WAITING_STUDENTS` (when no entry has `status = "waiting"`)
  - `502 BAD_GATEWAY` — `TWILIO_MOCK_FAILURE` (when notification record is persisted with `status = "failed"` so staff can retry)
  - `503 SERVICE_UNAVAILABLE` — `NETWORK_TIMEOUT`

---

### 6. List Notification Log

- **Method & Path:** `GET /api/v1/notifications`
- **Query Parameters (optional):**
  - `class_id` (`string`) — filter notifications belonging to a specific class
  - `status` (`queued | sent | failed`) — filter by delivery status
- **Request Body:** None
- **Response (`200 OK`):**
  ```json
  {
    "notifications": [
      {
        "id": "sms_01",
        "waitlist_entry_id": "wl_01",
        "to_phone": "+14155550101",
        "message": "Spot open in Morning Strength & Conditioning...",
        "status": "sent",
        "attempts": 1,
        "sent_at": "2026-11-29T11:05:00Z",
        "error": null
      }
    ]
  }
  ```
- **Error Codes:**
  - `400 BAD_REQUEST` — `INVALID_FILTER`
  - `503 SERVICE_UNAVAILABLE` — `NETWORK_TIMEOUT`

---

### 7. Retry Failed SMS

- **Method & Path:** `POST /api/v1/notifications/:notificationId/retry`
- **Request Body (optional):**
  ```json
  {
    "simulate_failure": false
  }
  ```
- **Behavior:** Re-attempts Twilio Mock delivery for a notification currently in `failed` status, increments `attempts`, and updates `status` (`sent` with `sent_at` and `error: null`, or `failed` with updated `error`).
- **Response (`200 OK`):**
  ```json
  {
    "notification": {
      "id": "sms_02",
      "waitlist_entry_id": "wl_02",
      "to_phone": "+14155550102",
      "message": "Spot open in Morning Strength & Conditioning...",
      "status": "sent",
      "attempts": 2,
      "sent_at": "2026-11-29T11:10:00Z",
      "error": null
    }
  }
  ```
- **Error Codes:**
  - `404 NOT_FOUND` — `NOTIFICATION_NOT_FOUND`
  - `409 CONFLICT` — `RETRY_NOT_ALLOWED` (when notification is already `sent` or `queued`)
  - `502 BAD_GATEWAY` — `TWILIO_MOCK_FAILURE`
  - `503 SERVICE_UNAVAILABLE` — `NETWORK_TIMEOUT`
