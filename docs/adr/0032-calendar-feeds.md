# ADR 0032: Calendar feeds for interviews (Phase 18b)

- Status: accepted
- Date: 2026-12-15
- Requirements: FR-PLT-08 (calendar integration for interviews), FR-CAN-13 (add to calendar)

## Decisions

- **A subscribed iCalendar feed instead of OAuth sync.**
  - Each person can make a private link. Google Calendar, Outlook and Apple Calendar subscribe
    to it and refresh it.
  - Rounds appear, move (`SEQUENCE` is the round's version) and disappear (cancelled rounds stay
    in the feed with `STATUS:CANCELLED`) without connecting anyone's calendar account.
  - It needs no Google or Microsoft app registration, no stored OAuth tokens and no write access
    to calendars. Two-way sync (free/busy, accepting from the calendar) is left for later.
- **The link is the credential.**
  - The token is 24 random bytes, shown once. Only its SHA-256 is stored (`calendar_feeds`, one
    row per user).
  - Making a new link replaces the old one; turning it off deletes the row. Both are audited.
  - The feed refuses deactivated users, is rate limited (120 an hour per link), and records when
    a calendar last fetched it.
- **What each person's feed holds.** Rounds with a time, from 30 days ago onward.
  - **Candidates:** their own rounds, titled by role and the public company name. A confidential
    company stays hidden.
  - **Our team:** rounds where they sit on the panel, scheduled the round, or own the
    application, titled with the candidate's name.
  - **Client users:** rounds of their own company only, where they sit on the panel or
    scheduled the round.
- **Format** (`calendarIcs` in contracts):
  - one-hour refresh hints;
  - lines folded at 75 octets without splitting characters (names may be in any script);
  - the meeting link as the location for calls, the address for in-person rounds.
- **UI.** An "Interviews in your calendar" card on every portal's security page. It shows the
  link once, with copy, "Add to Google Calendar" and a `webcal:` link for Outlook and Apple.
  It also offers a new link or turning the feed off.

## Not yet

- Two-way sync with Google or Microsoft (free/busy when proposing slots).
