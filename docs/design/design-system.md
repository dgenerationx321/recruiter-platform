# TalentBridge design system

The source of truth for how every portal looks and behaves. Tokens live in
[`packages/ui/src/styles.css`](../../packages/ui/src/styles.css); components in `packages/ui` (primitives) and
`packages/auth-ui` (auth and account screens). Read this before building any page.

## Direction: calm and professional

Three audiences share one system:

| Portal             | People                                               | What the design must do                         |
| ------------------ | ---------------------------------------------------- | ----------------------------------------------- |
| Internal workspace | Recruiters, screeners, leads, admins working all day | Dense, fast, quiet. Information first.          |
| Client portal      | HR and hiring managers at client companies           | Trustworthy and clear. Decisions in few clicks. |
| Candidate site     | Job seekers, mostly on Android phones                | Warm, simple, mobile-first, never intimidating. |

We deliberately avoid the generic AI-SaaS look: no glassmorphism, no purple/blue gradients, no default Tailwind
blue, no emoji icons, no stock illustrations. Product credibility comes from showing real product UI.

The direction was chosen with the UI/UX Pro Max skill's recruitment, B2B and accessibility data as input; its
default suggestion (glassmorphism, `#2563EB`, Plus Jakarta Sans) was rejected as too generic.

## Colour

| Token                          | Value                    | Use                                                                |
| ------------------------------ | ------------------------ | ------------------------------------------------------------------ |
| `primary`                      | `#0F5E58` deep teal      | Primary buttons, links, focus ring, selected states                |
| `primary-hover`                | `#0B4C47`                | Hover/pressed primary                                              |
| `primary-soft` / `-foreground` | `#E3F0ED` / `#0B4C47`    | Icon tiles, brand badges, selection                                |
| `accent`                       | `#D9922E` marigold       | Rare highlights only (status dots, "soon" badges). Never a button. |
| `background`                   | `#FAFAF7` warm off-white | Page background                                                    |
| `card`                         | `#FFFFFF`                | Surfaces                                                           |
| `foreground`                   | `#1A1C1E`                | Text                                                               |
| `muted-foreground`             | `#5F5A52`                | Secondary text                                                     |
| `border`                       | `#E4E1DA`                | Dividers, card outlines                                            |
| `input`                        | `#918B80`                | Form-control outlines (3.4:1, WCAG 1.4.11)                         |
| `destructive`                  | `#B42318`                | Errors, destructive actions                                        |
| `success`                      | `#1F7A4D`                | Success states                                                     |

Every text/background pair used is checked at **4.5:1 or better**; control outlines and focus at **3:1**.
Run the contrast check again whenever a token changes. Showcase panels use `#0C4642` with white text.

## Type

- **UI:** Source Sans 3 (variable, self-hosted via `next/font`). Body 15–16 px, line-height 1.5.
  Inputs are 16 px so iOS does not zoom.
- **Display:** Newsreader, weight 500, only for large editorial headlines (sign-in showcase, candidate home).
  Never for UI labels or data.
- Headings: semibold, tight tracking (`-0.02em`). Numbers in tables use `tabular-nums`.
- Hindi (FR-PLT-10): `Noto Sans Devanagari` is already in the font stack fallback.

## Layout and spacing

- Mobile first. Supported down to **360 px** with no horizontal scroll (the screenshot test enforces it).
- Breakpoints: `sm` 640, `md` 768, `lg` 1024, `xl` 1280. Content max width 72 rem (`max-w-6xl`); forms 400 px.
- Spacing on a 4 px grid; sections 24–40 px apart; cards pad 20–24 px.
- Grid wrappers use `grid-cols-1` (Tailwind v4: `minmax(0, 1fr)`). A bare `grid` sizes its column to the widest
  child's min-content, so one long name or toolbar can push a 360 px page into horizontal scroll.
- Radius: controls 8 px, cards 12 px. Elevation: hairline border plus `shadow-card`; popovers use `shadow-pop`.

## Components

Use what exists in `@recruit/ui` before adding anything:

`DataTable` (table from 768 px, one card per row below), `EmptyState`, `Dialog` (bottom sheet on phones,
centred from 640 px), `Select` (native, styled), `Checkbox`, `ChoiceRow`, `Textarea`,
`Button` (default, secondary, outline, ghost, link, destructive; `loading`), `Input`, `PasswordInput`,
`CodeInput` (one-time codes), `Field` / `FieldLabel` / `FieldDescription` / `FieldError`, `Card`, `Alert`,
`Badge`, `Switch`, `Tabs`, `DropdownMenu`, `Skeleton`, `Separator`, `Toaster` / `toast`, `Wordmark`.

New primitives follow shadcn/ui structure and naming, use the tokens above (never raw hex in components) and
ship with keyboard and screen-reader behaviour.

## Interaction rules

- Touch targets at least **44 × 44 px** (buttons are 44 px tall by default).
- Transitions 150–220 ms, ease-out; only colour, shadow and small transforms. `prefers-reduced-motion` disables
  animation globally.
- Every async action shows progress (`loading` buttons, skeletons), and every result is visible (toast or inline).
- Destructive actions confirm inline ("Yes, sign out everywhere"), not with browser dialogs.

## Forms

- Visible label for every field; placeholder is never the label.
- Validate on blur and on submit, show the error **under the field** with an icon, set `aria-invalid` and
  `aria-describedby`.
- Server errors appear in an `Alert` (`role="alert"`) above the fields; focus goes to the field to fix.
- Correct `type`, `inputMode` and `autocomplete` (`username`, `current-password`, `new-password`,
  `one-time-code`, `tel-national`, `email`). Paste is always allowed.
- Messages are plain, specific and blameless ("Enter a 10-digit Indian mobile number").

## Accessibility (WCAG 2.1 AA)

- Skip link on every page; landmarks (`header`, `nav`, `main`, `footer`).
- Visible focus (2 px teal outline) on every interactive element.
- Icons are decorative (`aria-hidden`) unless they are the only label, in which case they get `aria-label`.
- Colour is never the only signal (errors also have an icon and text).
- Language: `en-IN`; dates and times shown in IST.

## Sign-in screens

- Split layout from 1024 px: form left, showcase right. The showcase is decorative (`aria-hidden`) and shows
  real product UI with sample data, never statistics we cannot back up.
- Below 1024 px only the form is shown, starting near the top of the screen.
- One task per step; the URL does not change between sign-in steps, and step tokens live only in memory.

## Checking your work

- `pnpm --filter @recruit/e2e screenshots` captures every auth screen at 360, 768 and 1440 px into
  `e2e/screenshots/` and fails if any page scrolls horizontally. Review them before opening a PR.
- Browser flows: `pnpm --filter @recruit/e2e test:ui` (needs `pnpm infra:up`; starts `pnpm dev` if not running).
