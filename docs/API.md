# REST API Documentation

Base URL: `/api/v1` (Health check at `/api/health`)

All authenticated routes require `Authorization: Bearer <jwt_token>`.

## Health
- `GET /api/health` — Returns API status, MongoDB connection state, and uptime.

## Authentication (`/api/v1/auth`)
- `POST /auth/login` — Body: `{ email, password }`. Returns `{ token, user }`.
- `GET /auth/me` — Returns current authenticated user profile.
- `POST /auth/change-password` — Body: `{ currentPassword, newPassword }`.

## Events (`/api/v1/events`)
- `GET /events` — Admin gets all events with stats; Staff gets assigned active events.
- `GET /events/:eventId` — Get single event details.
- `POST /events` *(Admin)* — Create event with capacity and lunch/dinner windows.
- `PATCH /events/:eventId` *(Admin)* — Update event settings or capacity (`>= registeredCount`).
- `PATCH /events/:eventId/distribution` *(Admin)* — Body: `{ distributionEnabled: boolean }`.
- `DELETE /events/:eventId` *(Admin)* — Delete event and cascade cleanup attendees, QR tokens, redemptions, and scan logs.

## Attendees (`/api/v1/attendees`) *(Admin only)*
- `GET /attendees?eventId=&search=&mealStatus=&isActive=&page=&limit=`
- `POST /attendees/event/:eventId` — Add single attendee, issue QR, queue Email & SMS.
- `POST /attendees/event/:eventId/validate-upload` — `multipart/form-data` (`file`: `.csv` or `.xlsx`). Pre-validates and returns valid, duplicate, and invalid rows.
- `POST /attendees/event/:eventId/bulk-import` — `multipart/form-data` (`file`: `.csv` or `.xlsx`). Imports valid rows within capacity and issues QRs.
- `PATCH /attendees/:attendeeId` — Edit details, meal eligibility, or deactivate attendee.
- `DELETE /attendees/:attendeeId` — Delete attendee and free event capacity.
- `POST /attendees/bulk-delete` — Body: `{ attendeeIds: string[] }`. Bulk delete selected attendees.

## Staff (`/api/v1/staff`) *(Admin only)*
- `GET /staff` — List all staff accounts.
- `POST /staff` — Create staff account `{ name, email, password, assignedEvents }`.
- `PATCH /staff/:staffId` — Update staff details, assigned events, active status, or password.
- `DELETE /staff/:staffId` — Delete a staff user account.

## QR Codes & Public Pass
- `GET /qr?eventId=&status=&page=&limit=` *(Admin)* — List issued QR tokens.
- `GET /qr/attendee/:attendeeId` *(Admin)* — Preview active QR PNG DataURL & public pass URL.
- `POST /qr/attendee/:attendeeId/regenerate` *(Admin)* — Revoke active QR and issue new version.
- `DELETE /qr/:tokenId` *(Admin)* — Delete a QR token record.
- `GET /pass/:passToken` *(Public, rate-limited)* — Read-only mobile pass endpoint returning event info, attendee name/ID, meal status, and on-demand QR PNG DataURL.

## Scanning & Verification (`/api/v1/scans`)
- `POST /scans/verify` *(Admin/Staff)* — Body: `{ qrPayload, eventId, mealType }`.
  - `200 OK`: `SUCCESS`
  - `409 Conflict`: `FOOD ALREADY COLLECTED` (includes `previousRedemption.collectedAt` and `verifiedBy`)
  - `400/403`: `INVALID QR CODE - ACCESS DENIED` / `UNAUTHORIZED` / `OUTSIDE_WINDOW` / `NOT_ELIGIBLE`
- `GET /scans/stats/:eventId` *(Admin/Staff)* — Meal counters and recent scan history.
- `GET /scans/logs?eventId=&result=&mealType=&page=&limit=` *(Admin)* — Full scan log history.

## Reports & Exports (`/api/v1/reports`) *(Admin only)*
- `GET /reports/dashboard?eventId=` — Returns all 12 KPIs and chart series.
- `GET /reports?eventId=&reportType=&search=&sortBy=&sortOrder=&page=&limit=`
  - `reportType`: `all_attendees | lunch_distributed | dinner_distributed | both_meals | only_lunch | only_dinner | no_food | duplicate_scans | invalid_scans | staff_wise | time_wise`
- `GET /reports/export?format=csv|xlsx|pdf&...` — Downloads report in CSV, Excel, or PDF format.

## Notifications & WhatsApp (`/api/v1/notifications` & `/api/v1/webhooks/whatsapp`)
- `GET /notifications?eventId=&channel=&status=&page=&limit=` *(Admin)* — Returns paginated notification history, summary aggregates, and WhatsApp status breakdown (`total`, `pending`, `sent`, `delivered`, `read`, `failed`).
- `GET /notifications/whatsapp/config?checkTemplates=true` *(Admin)* — Returns non-secret Meta WhatsApp Cloud API readiness and optional live WABA template approval status.
- `POST /notifications/whatsapp/test` *(Admin, rate-limited)* — Body: `{ to, templateName?, languageCode?, bodyParams? }`. Sends a test template message (defaults to `hello_world` / `en_US`).
- `POST /notifications/whatsapp/resend-failed` *(Admin, rate-limited)* — Body: `{ eventId? }`. Re-queues failed WhatsApp notifications.
- `POST /notifications/bulk-resend` *(Admin, rate-limited)* — Body: `{ attendeeIds?: string[], eventId?: string, sendToAll?: boolean, channels?: ['email', 'sms', 'whatsapp'], preventDuplicates?: boolean }`
- `POST /notifications/attendee/:attendeeId/resend` *(Admin)* — Body: `{ channels?: ['email', 'sms', 'whatsapp'], preventDuplicates?: boolean }`
- `POST /notifications/:notificationId/retry` *(Admin)* — Retry a failed/sent notification job.
- `DELETE /notifications/:notificationId` *(Admin)* — Delete a notification log record.
- `DELETE /notifications?eventId=&status=` *(Admin)* — Bulk clear notification logs (e.g., `status=failed`).
- `GET /webhooks/whatsapp` *(Public Meta verification)* — Verifies `hub.verify_token` and echoes `hub.challenge`.
- `POST /webhooks/whatsapp` *(Public Meta signed webhook)* — Verifies `X-Hub-Signature-256` with `WHATSAPP_APP_SECRET`, deduplicates events, and updates `sent`, `delivered`, `read`, and `failed` timestamps.

## Audit Logs (`/api/v1/audit-logs`) *(Admin only)*
- `GET /audit-logs?eventId=&action=&page=&limit=`
