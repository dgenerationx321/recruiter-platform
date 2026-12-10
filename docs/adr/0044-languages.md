# ADR 0044: Multi-language ready, with Hindi on the job board (Phase 29)

- Status: accepted
- Requirements: FR-PLT-10 (multi-language UI ready: English first, Hindi later)

## Decision

- **Dictionaries.** Messages live in `@recruit/contracts` (`i18n/messages.ts`) as one dictionary per language. English is the source. Every other language is typed `Record<MessageKey, string>`, so a missing translation fails the build.
- **Choosing a language.**
  - Candidates pick a language with the switcher in the site header (English, हिन्दी). The choice is kept in a `lang` cookie for a year.
  - Server components read it with `getLocale()`; client components use `useT()` under a `LocaleProvider`.
  - `<html lang>` follows the choice (`en-IN` / `hi-IN`), for screen readers and search engines.
- **What is translated now:** the public job board's frame. That is the header, footer, home page and search bar, where most first-time visitors land.
- **What stays English for now:**
  - Job content written by recruiters and admin-edited CMS text (single-language).
  - The candidate portal's inner pages.
  - The staff and client portals, used by business users.

  New screens add their strings to the dictionaries as they are touched.

- **Fonts.** The UI font has no Devanagari glyphs, so Hindi falls back to the system Devanagari font, which every target platform has.

## Later

- Moving the candidate portal pages and emails onto the dictionaries.
- Per-language CMS content.
- Hindi job alerts.
