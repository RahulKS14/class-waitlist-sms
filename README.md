# Class Waitlist SMS Notification Job (Twilio Mock)

A React + TypeScript + Vite floor-staff console for managing class waitlists and triggering mock Twilio SMS notifications for the next student in line, designed with strict accessibility, XSS sanitization, and slow-3G resilience.

# link Demo Link 
https://class-waitlist-sms-9r6c.vercel.app/

## Features

- **Class Directory & Instant Search:** Filter seeded classes by class name or instructor with `"No data found"` empty-state handling.
- **FIFO Waitlist Management:** View waitlist positions and statuses (`waiting`, `notified`, `enrolled`, `expired`), add students with strict E.164 phone validation (`^\+[1-9]\d{1,14}$`) and XSS input sanitization, and remove entries with automatic position compaction.
- **Notify Next in Line (Twilio Mock):** Dispatches simulated SMS notifications via `src/services/mockTwilio.ts`, marks the next waiting student as `notified`, and records delivery attempts in the SMS Notification Log.
- **Spotty 3G & Failure Resilience:**
  - `src/services/mockApi.ts` persists state in `localStorage` and simulates 1–2s 3G latency with a live `role="status"` (`aria-live="polite"`) loading indicator.
  - Optional failure toggle (`Simulate Spotty Network / SMS Failure`) to verify `role="alert"` error banners, network retry recovery, and `"Retry SMS"` on failed notifications.
- **Monochromatic Corporate Design & Accessibility:** Built exclusively with CSS variables (black/white/neutrals plus one `--color-error` variable for invalid fields), `16px`/`32px` spacing steps, semantic HTML landmarks, accessible form labels, and visible `:focus-visible` outlines.
- **Simulated Telemetry:** Logs `[Analytics] User interacted with Class Waitlist SMS Notification Job (Twilio Mock)` to `console.log` after primary actions.

## Tech Stack

- **Frontend:** React 19, TypeScript (strict), Vite
- **Testing:** Vitest, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `jsdom`
- **Linting:** ESLint 9 flat config (`typescript-eslint` `strictTypeChecked`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `eslint-plugin-unused-imports`, `--max-warnings 0`)

## Prerequisites

- Node.js `>= 20` (tested on `v24.20.0`)
- npm `>= 10` (tested on `11.19.0`)

## Setup & Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Optional environment placeholders:**
   Copy `.env.example` to `.env` if you want to customize placeholder mock Twilio metadata (no real API keys are used or required):
   ```bash
   cp .env.example .env
   ```

3. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open the local URL printed by Vite in your browser.

## Available Scripts

- `npm run dev` — Start Vite development server
- `npm run build` — Run TypeScript type-checking (`tsc -b`) and production Vite build
- `npm test` — Run the Vitest test suite (`vitest run`)
- `npm run test:watch` — Run Vitest in watch mode
- `npm run lint` — Run strict ESLint (`eslint . --max-warnings 0`)

## Project Structure

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Mermaid ERD (`classes`, `students`, `waitlist_entries`, `sms_notifications`) and REST API contracts
- [PROMPTS.md](PROMPTS.md) — Chronological AI prompt traceability log
- [src/services/mockApi.ts](src/services/mockApi.ts) — `localStorage`-backed mock database and API layer with 1–2s 3G latency simulation
- [src/services/mockTwilio.ts](src/services/mockTwilio.ts) — Console-logging Twilio SMS mock (no real credentials or external requests)
- [src/utils/sanitize.ts](src/utils/sanitize.ts) — XSS input sanitizer
- [src/utils/validation.ts](src/utils/validation.ts) — Required-field and E.164 phone validator
- [src/utils/telemetry.ts](src/utils/telemetry.ts) — Simulated analytics logger
- [src/App.tsx](src/App.tsx) & [src/index.css](src/index.css) — Main application UI and monochromatic CSS variables
