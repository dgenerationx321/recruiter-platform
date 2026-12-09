# ADR 0008: Public job board (Phase 5a)

- Status: accepted
- Date: 2026-12-10
- Requirements: FR-CAN-04 (job search), FR-CAN-05 (job page, SEO URL, Google Jobs data)
- Builds on: [ADR 0005](0005-jobs.md), [ADR 0007](0007-bulk-import-and-search.md)

## API

- **Endpoints.** These are public: no sign-in, `@Public()`.
  - `GET /public/jobs?q=&location=&exp=&minSalary=&workMode=&type=&posted=&sort=&page=` searches the board.
  - `GET /public/jobs/:slug` returns one job.
  - `GET /public/jobs/sitemap` returns `{ slug, updatedAt }` for every job on the board.
- **What "on the board" means.** One rule, `boardWhere` in the database and `boardFilters` in
  Elasticsearch: a job is shown when it is all of the following:
  - status `live`;
  - visibility `public` or `confidential` (never `internal`);
  - published;
  - not past `closesAt`.

  On-hold, filled and cancelled jobs drop off, as ADR 0005 requires.

- **Search, then the database.** Elasticsearch (`jobs` alias) finds and orders the ids. The rows
  then come from MySQL with `boardWhere` applied again, in the same pattern as candidate search
  (ADR 0007). A job paused a moment ago therefore disappears before the index catches up. The
  index definition moved to `@recruit/server-core` (`JOBS_INDEX`) so the API and the worker
  share it.
- **Keywords.** Plain words, not the recruiters' boolean syntax. It is a `multi_match`
  `cross_fields` query with `operator: and` over title^4, skills^3, places and description. A
  candidate typing "java pune" finds Java jobs in Pune.
- **Location** is free text, matched against city names, or against state names exactly after
  title-casing ("karnataka" finds Bengaluru jobs). Free text keeps URLs readable for SEO
  (`/jobs?q=java&location=pune`) and needs no lookup call on the page.
- **Experience** is the candidate's: a job matches when its range includes it. **Salary** keeps
  jobs whose maximum reaches the figure; jobs that do not disclose pay drop out of a salary
  filter.
- **Bad query strings never fail.** Every field uses `.catch()` to fall back to its default. A
  hand-edited or truncated URL shows results instead of a 400 page. Paging stops at 1,000
  results.
- **What the public sees** (`PublicJobViews`):
  - A confidential job's company is `null`. The client name is only in the index and is never
    read back.
  - Screening questions are listed without their knockout rule or expected answer.
  - No internal fields: status, priority, SLA, assignees, client id.
- **Caching instead of rate limits.** Responses send `Cache-Control: public, max-age=60` (the
  sitemap 15 minutes). The pages render on the Next server, so every request reaches the API
  from one IP. A per-IP limit would throttle all visitors together, so there is none on these
  read endpoints. A CDN in front of the site absorbs bursts.
- **Industry filter (FR-CAN-04) is deferred.** Client organisations do not record an industry
  yet. It will come with the client profile work, as a field on `organizations` and the job
  document.

## Web (`apps/web-candidate`)

- `/jobs` and `/jobs/[slug]` are **server components**. Search and filters are plain GET forms,
  so they work before JavaScript loads and every search is a shareable, crawlable URL.
  - The filters render twice, as a disclosure on phones and a sidebar on desktop, with
    separate id prefixes.
- **SEO.**
  - Per-page titles, such as "Java jobs in Pune" and "Senior Java Developer at Acme in Pune".
  - A canonical URL.
  - `noindex` on filtered, sorted or deep result pages.
  - `sitemap.xml` (revalidated every 15 minutes) and `robots.txt`.
  - `NEXT_PUBLIC_SITE_URL` gives the public origin.
- **Google Jobs.** `jobPostingJsonLd` (in contracts, unit-tested) builds the schema.org
  JobPosting:
  - A confidential job is posted under the agency's name.
  - Salary is in rupees a year.
  - Remote jobs are `TELECOMMUTE` with an India requirement.
  - It is inlined with `scriptJson`, which escapes `<`.
- **Builds without the API.** The home page's "Latest jobs" list and the sitemap catch fetch
  errors, so `next build` succeeds when the API is not running (as in CI). They fill in on the
  first revalidation.
- **Apply.** "Apply now" links to `/jobs/[slug]/apply`. That route needs a candidate session
  (proxy and `PortalGuard`), and it holds a placeholder until applications ship in phase 5b.
