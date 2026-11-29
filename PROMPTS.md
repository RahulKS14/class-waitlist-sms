# Prompt Traceability Log (`PROMPTS.md`)

This file documents the exact sequence of prompts used to guide the AI assistant while building **Class Waitlist SMS Notification Job (Twilio Mock)**.

---

## Prompt 1 — Project Scaffold & Architecture Planning

**Date:** 2026-11-29  
**Stage:** Step 1 (Scaffold + ERD + API Contracts, no feature code)

**Prompt:**
> Read TRD.md in this repo. You are building "Class Waitlist SMS Notification Job (Twilio Mock)".
>
> Step 1 only — do NOT write feature code yet.
> 1. Scaffold a project: React + TypeScript + Vite, Vitest + @testing-library/react + jsdom, ESLint (strict, zero warnings, no unused imports).
> 2. Create docs/ARCHITECTURE.md containing:
>    - Database schema / ERD (as a Mermaid erDiagram) with tables: classes (id, name, instructor, start_time, capacity, enrolled_count), students (id, name, phone_e164, created_at), waitlist_entries (id, class_id FK, student_id FK, position, status: waiting|notified|enrolled|expired, joined_at), sms_notifications (id, waitlist_entry_id FK, to_phone, message, status: queued|sent|failed, attempts, sent_at, error).
>    - API contracts (method, path, request body, response, error codes) for: list classes, get class waitlist, add student to waitlist, remove from waitlist, trigger "notify next in line" job, list notification log, retry failed SMS.
> 3. Create PROMPTS.md in the root and log this prompt as Prompt 1.
> Stop after this and summarise what you created.

**Outcome:**
- Scaffolded React + TypeScript + Vite + Vitest (`@testing-library/react`, `@testing-library/jest-dom`, `jsdom`) + strict ESLint (`--max-warnings 0`, `eslint-plugin-unused-imports`, `typescript-eslint` strictTypeChecked).
- Authored [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) with the 4-table Mermaid ERD and 7 REST API contracts.
- Created `PROMPTS.md` in the repository root.

---

## Prompt 2 — TDD Test Suite (Failing Tests First)

**Date:** 2026-11-29  
**Stage:** Step 2 (Vitest + Testing Library test suite written before implementation)

**Prompt:**
> Now write the test suite FIRST using Vitest + Testing Library, based on ARCHITECTURE.md and TRD.md. Do not implement features yet — tests should fail.
> Cover:
> - Happy path: view classes, view waitlist, add student, trigger "notify next" which calls a mock Twilio service and marks entry as notified.
> - Empty states: empty class list / empty waitlist / no search results show "No data found".
> - Loading: a visible loading indicator (role="status", aria-live) appears during every async call (mock API has 1–2s simulated delay to mimic 3G).
> - Invalid inputs: empty name or invalid phone (not E.164 like +919876543210) blocks submit, field gets aria-invalid="true" and red error style + message.
> - Network failure: mock API can randomly fail; UI shows a retry message instead of crashing; failed SMS can be retried.
> - XSS: input like <script>alert(1)</script> is sanitized before being stored in state.
> - Telemetry: console.log "[Analytics] User interacted with Class Waitlist SMS Notification Job (Twilio Mock)" after each primary action.
> - a11y: all buttons/inputs have labels and are reachable by keyboard.
> Run the tests, confirm they fail, and append this prompt to PROMPTS.md as Prompt 2.

**Outcome:**
- Authored [src/App.test.tsx](src/App.test.tsx) and [src/App.edgeCases.test.tsx](src/App.edgeCases.test.tsx) covering all happy-path, empty-state, 3G loading, validation, network failure & SMS retry, XSS sanitization, telemetry, and accessibility requirements.
- Ran `npm test` and confirmed feature tests fail prior to implementation.

---

## Prompt 3 — Feature Implementation & Full Verification

**Date:** 2026-11-29  
**Stage:** Step 3 (Implementation of mock services, sanitization, monochromatic accessible UI, and full verification)

**Prompt:**
> Now implement the app so all tests pass. Rules:
> - No real backend: create src/services/mockApi.ts (localStorage as the "database", follows ARCHITECTURE.md schema, simulated 1–2s latency, optional random failure) and src/services/mockTwilio.ts (fake sendSms that only logs to console and returns success/failure — NO real API keys, use .env.example with placeholders only).
> - Sanitize all text input (e.g. DOMPurify or escaping) before storing in state.
> - Design: clean monochromatic corporate style using CSS variables only (black/white/greys), spacing in 16px/32px steps, no random hex colors except one error red for invalid fields, defined as a variable.
> - Accessibility: semantic HTML, labels on every input, aria-live for loading/errors, visible focus outlines, aim for 100% Lighthouse accessibility.
> - Seed a few sample classes and students so the demo isn't empty.
> Run tests and ESLint until everything passes with zero warnings. Append this prompt to PROMPTS.md as Prompt 3.

**Outcome:**
- Implemented [src/services/mockTwilio.ts](src/services/mockTwilio.ts), [src/services/mockApi.ts](src/services/mockApi.ts) (`localStorage` persistence, 1–2s 3G latency, seeded classes/students/waitlist/notification, optional failure simulation), and [.env.example](.env.example).
- Implemented XSS sanitization ([src/utils/sanitize.ts](src/utils/sanitize.ts)), E.164 & required-field validation ([src/utils/validation.ts](src/utils/validation.ts)), telemetry ([src/utils/telemetry.ts](src/utils/telemetry.ts)), TypeScript domain types ([src/types/waitlist.ts](src/types/waitlist.ts)), and [src/vite-env.d.ts](src/vite-env.d.ts).
- Implemented the monochromatic corporate UI and accessible semantic controls in [src/App.tsx](src/App.tsx) and [src/index.css](src/index.css).
- Verified `npm run lint` (`--max-warnings 0`), `npm run build` (`tsc -b && vite build`), and `npm test` (`2 passed (2)`, `10 passed (10)`).

---

## Prompt 4 — Definition of Done Audit & README

**Date:** 2026-11-29  
**Stage:** Step 4 (Final DoD verification, PII/credential audit, `.gitignore` & placeholder cleanup, `README.md`)

**Prompt:**
> Go through the Definition of Done checklist in TRD.md item by item:
> - npm run build succeeds, npm run test all green, npm run lint zero warnings, no unused imports
> - all happy + unhappy path criteria met
> - PROMPTS.md complete with every prompt in order
> - no API keys or real phone numbers/PII hardcoded
> Fix anything missing, then write a README.md with setup/run steps. Append this prompt to PROMPTS.md as Prompt 4 and show me the final checklist with ✅/❌.

**Outcome:**
- Audited repository against every TRD Definition of Done criterion (build, tests, strict ESLint with zero warnings and `unused-imports/no-unused-imports`, happy/unhappy paths, `PROMPTS.md` completeness, and absence of real API keys or PII).
- Hardened `.gitignore` for `.env*` files (preserving `.env.example`) and normalized the phone input placeholder in [src/App.tsx](src/App.tsx) to the reserved fictional `555-01xx` range (`+14155550100`).
- Created [README.md](README.md) with setup, scripts, and architecture documentation.
- Re-verified `npm run lint`, `npm run build`, and `npm test`.
