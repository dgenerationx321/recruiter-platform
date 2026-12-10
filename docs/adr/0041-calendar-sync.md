# ADR 0041: Two-way calendar sync with Google and Microsoft (Phase 26)

- Status: accepted
- Requirements: FR-PLT-08 (calendar integration, Google and Microsoft, for interviews); builds on ADR 0032 (one-way feeds)

## Decision

- **Connecting.** Staff and client users connect Google Calendar or Outlook from their security page, using OAuth with offline access and the least scopes: events and free/busy.
  - The OAuth `state` is random, kept in Redis for 10 minutes and usable once.
  - The return address must be one of our portal origins (`CORS_ORIGINS`), so there is no open redirect.
  - Refresh and access tokens are encrypted at rest with the shared `SecretBox`. Connecting and disconnecting are audited.
  - A provider is offered only when its app credentials are configured. Without them the card does not appear, and the iCalendar feed (ADR 0032) still works.
- **Writing interviews** (worker, new `calendar-sync` queue). `interview.scheduled` and `interview.cancelled` are routed there as well as to notifications.
  - Each panelist with a connected calendar gets the round as an event: candidate name, job, round and how to join, without contact details.
  - A reschedule updates the same event (via `calendar_event_links`). A cancellation, or a person removed from the panel, deletes it.
  - A new connection (`calendar.connected`) back-fills the person's upcoming rounds.
- **Reading busy times.** `GET /me/calendar-connections/busy` returns busy blocks only, never titles, for up to 10 people over at most two weeks.
  - Our team may look up anyone; a client only people in its own organization.
  - The schedule dialog warns "X is busy at slot N" for panelists with a connected calendar.
- **Failures.**
  - Tokens are refreshed when within a minute of expiry.
  - A revoked grant marks the connection `needs_reconnect`, and the card asks the person to reconnect.
  - A provider outage is retried by the queue.
  - One person's failing calendar never blocks the others.
- **Shared client.** `CalendarClient` in `server-core` serves both the API (OAuth, free/busy) and the worker (events). It takes an injectable `fetch` and overridable endpoints, so tests use a local fake.

## Setup

Register OAuth apps and set the following, with the redirect `<CALENDAR_OAUTH_REDIRECT_BASE>/public/calendar-oauth/<provider>/callback` (see `.env.example`):

- `GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET`
- `MICROSOFT_CALENDAR_CLIENT_ID` and `MICROSOFT_CALENDAR_CLIENT_SECRET`
- `CALENDAR_OAUTH_REDIRECT_BASE`

The worker needs the same client ids and secrets to refresh tokens.

## Later

- Accepting or declining from the calendar flowing back into the interview.
- Picking slots automatically from everyone's free time.
- Candidates connecting their own calendars.
