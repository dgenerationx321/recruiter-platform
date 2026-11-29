# TalentBridge RPO Platform — PRD, HLD, LLD & Build Plan

Nov 28, 2026 · Kumar Deepak

> Recreated from the exported PDF. Diagrams are converted to Mermaid so they stay readable as text (for Claude Code) and render on GitHub/VS Code.

---

## 1. Executive summary

We build an RPO (Recruitment Process Outsourcing) platform, not just a job board: clients post jobs, our internal team sources and screens with AI help, and only a curated shortlist reaches the client. One modular backend powers five surfaces (public job board, candidate portal, client portal, internal recruitment workspace, super-admin), so new modules plug in later without rewrites.

**Product in one line:** "Naukri for candidates + an ATS for our recruiters + a hiring portal for our clients", connected by one candidate–job pipeline.

**How we make money (to confirm in Open questions):**

- Placement fee per hire, usually a % of the candidate's annual CTC, with a replacement guarantee period.
- Monthly retainer or per-position fee for RPO clients.
- Later: paid job postings for self-serve employers and premium candidate features (Pro resume builder, profile boost).

**Where "lead generation" fits:** the job board creates two kinds of leads. Candidates who register grow our talent database. Employers who come to post jobs become sales leads for the BD team, who convert them into paying clients.

| Goal                     | Metric                                            | Target (first 12 months) |
| ------------------------ | ------------------------------------------------- | ------------------------ |
| Faster shortlisting      | Time from job approval to first client submission | Under 48 hours           |
| Better shortlist quality | Submissions that reach client interview           | Over 40%                 |
| Recruiter productivity   | Resumes screened per recruiter per day            | 3x the manual baseline   |
| Client stickiness        | Clients posting a second job within 90 days       | Over 60%                 |
| Talent database growth   | Searchable candidate profiles                     | 1 lakh+                  |
| Revenue visibility       | Offers-to-invoice tracked in-system               | 100%                     |

The targets are starting proposals; revise them once you have baseline numbers from current operations.

---

## 2. Gap analysis and senior recommendations

The core loop (client posts → we source → AI + recruiter screen → client decides) is sound, but the idea stops at "client selects/rejects". The money, legal risk and long-term moat sit in the parts not yet described: consent, candidate ownership, interviews-to-joining, and billing.

### 2.1 Gaps in the current idea

| #   | Gap                                                          | Why it matters                                                                                           | Recommendation                                                                                                                                                  |
| --- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Business model not defined (RPO vs job board vs marketplace) | Decides who sees what, pricing, and which panel is primary                                               | RPO-first. The job board is the candidate acquisition funnel, not the product                                                                                   |
| 2   | Client-posted jobs go live directly                          | Fake/low-quality JDs, wrong salary, brand risk                                                           | Client jobs enter an **approval queue**; admin/account manager enriches and approves before publishing                                                          |
| 3   | Client sees full candidate details                           | Client can contact the candidate directly and skip our fee                                               | Mask contact details on submission; reveal only after the client moves the candidate to interview, and log every reveal                                         |
| 4   | No candidate ownership rule                                  | Two recruiters submit the same person; a client re-hires a candidate we sent 3 months ago without paying | **Ownership window** (e.g. 6 months per candidate per client) + duplicate check on submit                                                                       |
| 5   | No candidate consent before submission                       | DPDP Act 2023 requires consent and purpose; candidates get upset when profiles reach unknown companies   | "Right to represent" consent (WhatsApp/email one-tap) before a profile goes to a client                                                                         |
| 6   | Recruiter vs screener roles overlap                          | Unclear handoffs cause delays and blame                                                                  | Recruiter = sourcing + candidate contact; Screener = quality gate before client. Keep roles **configurable** via RBAC, not hard-coded panels                    |
| 7   | Flow ends at select/reject                                   | Interviews, offer, joining and drop-outs are where most hires fail                                       | Add Interview, Offer, Joining and Replacement modules                                                                                                           |
| 8   | No billing                                                   | Revenue leaks if invoices are tracked in Excel                                                           | Contracts (fee %, replacement days) → auto invoice on joining → payment tracking                                                                                |
| 9   | "Candidate reply" not designed                               | Communication is scattered across WhatsApp, calls and email                                              | Unified communication log + templates for email/WhatsApp/SMS; call notes                                                                                        |
| 10  | No job allocation or SLA                                     | Jobs sit unworked; no accountability                                                                     | Assign recruiters per job, SLA timers (first submission in 48h), escalation                                                                                     |
| 11  | AI screening treated as a black box                          | Bias, legal risk, wrong rejections, unpredictable cost                                                   | Human-in-the-loop, explainable scores, blind scoring, prompt versioning, cost caps (Section 6)                                                                  |
| 12  | Sourcing assumes only applicants                             | Applicants alone rarely fill niche roles                                                                 | Bulk resume upload, email-inbox parsing, referrals, our own DB search; job-board APIs (Naukri/LinkedIn) are restricted, so plan for manual export → bulk import |
| 13  | No audit trail                                               | Disputes with clients over "who sent whom, when"                                                         | Immutable activity timeline + audit logs on every status change                                                                                                 |
| 14  | Client-side team not modelled                                | Real clients have HR, hiring managers and interviewers                                                   | Client org with its own users and roles                                                                                                                         |
| 15  | Lead generation for clients missing                          | Employers who sign up need a sales follow-up                                                             | Simple BD/lead module now, or sync to the existing CRM (Enterbase)                                                                                              |

### 2.2 Senior PM view

- Win on **speed and shortlist quality**, not features. A client cares that 5 good profiles arrive in 48 hours.
- Build the internal workspace first. Your recruiters are the first users and the revenue engine; the candidate resume builder can wait.
- Separate **internal pipeline stages** (detailed) from **candidate-visible status** (simple) and **client-visible status** (only what we submitted).

### 2.3 Senior BA view

- Every status change needs a reason code (rejection reason, drop-out reason). Without it, reports are useless.
- Agree definitions early: what counts as a "submission", "hire", "joining", "replacement".
- Contract terms (fee %, replacement days, payment terms) must live in the system, per client.

### 2.4 Senior architect view

- **Modular monolith first, microservices later.** One deployable backend with strict module boundaries gives 90% of the benefit at 20% of the ops cost. Extract a module (e.g. AI, search, notifications) only when its load demands it.
- **One internal app, role-based views**, not three separate CRMs. Recruiter, screener and team-lead "panels" are the same app with different permissions and dashboards. This is what makes it expandable.
- **Tenant-ready from day one:** every business table carries `org_id`. Later you can sell the same platform as a white-label ATS to other agencies.
- **Event-driven inside the monolith:** modules talk through domain events (outbox + BullMQ), so adding a new module means subscribing to events, not editing old code.
- Reuse your team's strengths: Node.js (TypeScript), Next.js, MySQL 8, Elasticsearch 8, Redis/BullMQ on DigitalOcean.

---

## 3. Portals, personas and roles

The platform has **4 frontend apps and 11 roles**. Your "3 panels" (company, recruiter, screener) become one client portal plus one internal workspace whose views change by role.

### 3.1 Portals (frontend apps)

| App                            | Users                                               | Purpose                                                                          | Domain (example)     |
| ------------------------------ | --------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------- |
| Public site + Candidate portal | Visitors, candidates                                | SEO job board, apply, profile, resume builder, application tracker               | `jobs.example.com`   |
| Client portal                  | Client admin, hiring manager, interviewer           | Post jobs, review shortlists, give feedback, schedule interviews, invoices       | `client.example.com` |
| Internal workspace (ATS)       | Recruiter, screener, team lead, account manager, BD | Sourcing, screening, pipeline, submissions, client coordination                  | `app.example.com`    |
| Super admin console            | Super admin, ops admin, finance                     | Masters, clients, contracts, users/RBAC, job approval, billing, AI config, audit | `admin.example.com`  |

Public site and candidate portal share one Next.js app. Admin console can start as a section inside the internal workspace and split out later.

### 3.2 Personas

- **Candidate (Riya, 4 yrs, Java developer):** wants relevant jobs, one-click apply, and to know where her application stands.
- **Client HR (Amit, HR at a mid-size company):** wants 5 good profiles fast, with a clear summary, without chasing the agency on calls.
- **Hiring manager / interviewer (client side):** reviews profiles, gives interview feedback.
- **Recruiter (internal):** works 8–15 jobs at a time; needs search, bulk actions, templates and reminders.
- **Screener (internal):** quality gate; checks fit, communication, CTC and notice period before the client sees anyone.
- **Team lead:** allocates jobs, watches SLAs and recruiter productivity.
- **Account manager (KAM):** owns the client relationship; approves client JDs, handles escalations.
- **Super admin / Finance:** platform config, contracts, invoices, audit.

### 3.3 Roles and permission matrix

Permissions are data, not code: `module.resource.action` plus a **scope** (own, team, org, all). The matrix below is the default seed; admins can create custom roles.

| Capability                           | Candidate | Client admin           | Hiring mgr            | Interviewer    | Recruiter      | Screener  | Team lead | Account mgr   | BD  | Super admin | Finance |
| ------------------------------------ | --------- | ---------------------- | --------------------- | -------------- | -------------- | --------- | --------- | ------------- | --- | ----------- | ------- |
| Create job                           | No        | Yes (draft → approval) | Yes (draft)           | No             | Yes (internal) | No        | Yes       | Yes           | No  | Yes         | No      |
| Approve / publish job                | No        | No                     | No                    | No             | No             | No        | Yes       | Yes           | No  | Yes         | No      |
| Assign recruiters to job             | No        | No                     | No                    | No             | No             | No        | Yes       | Yes           | No  | Yes         | No      |
| Search full candidate DB             | No        | No                     | No                    | No             | Yes            | Yes       | Yes       | Yes           | No  | Yes         | No      |
| See candidate contact details        | Self      | After interview stage  | After interview stage | No             | Yes            | Yes       | Yes       | Yes           | No  | Yes         | No      |
| Run / view AI screening              | No        | Summary only           | Summary only          | No             | Yes            | Yes       | Yes       | Yes           | No  | Yes         | No      |
| Move pipeline stage (internal)       | No        | No                     | No                    | No             | Own jobs       | QC stages | Team      | Client's jobs | No  | All         | No      |
| Submit candidate to client           | No        | No                     | No                    | No             | Via screener   | Yes       | Yes       | Yes           | No  | Yes         | No      |
| Shortlist / reject submitted profile | No        | Yes                    | Yes                   | No             | No             | No        | No        | No            | No  | Yes         | No      |
| Interview feedback                   | No        | Yes                    | Yes                   | Yes (assigned) | No             | No        | No        | No            | No  | Yes         | No      |
| Offers and joining                   | View own  | Yes                    | View                  | No             | Update         | No        | Yes       | Yes           | No  | Yes         | View    |
| Contracts and invoices               | No        | View own               | No                    | No             | No             | No        | No        | View          | No  | Yes         | Yes     |
| Client leads (BD)                    | No        | No                     | No                    | No             | No             | No        | No        | View          | Yes | Yes         | No      |
| Users, roles, masters, settings      | No        | Own org users          | No                    | No             | No             | No        | No        | No            | No  | Yes         | No      |
| Audit logs                           | No        | No                     | No                    | No             | No             | No        | Team      | No            | No  | Yes         | No      |

---

## 4. End-to-end workflow

A job moves through 12 steps from requisition to invoice; the client only ever sees step 9 onward, and only for candidates who passed AI ranking, a recruiter review, candidate consent and screener QC.

```mermaid
flowchart TD
    A["1. Job requisition<br/>Client or internal"] --> B["2. Approve + enrich<br/>Account manager"]
    B -- changes needed --> A
    B --> C["3. Publish + assign<br/>Team lead"]
    C --> D["4. Source candidates<br/>Recruiter"]
    D --> E["5. AI screen + rank<br/>Background workers"]
    E --> F["6. Review + L1 call<br/>Recruiter"]
    F --> G["7. Candidate consent<br/>Candidate, one tap"]
    G --> H["8. Screener QC<br/>Quality gate"]
    H -- send back --> F
    H --> I["9. Submit to client<br/>Masked profile"]
    I --> J["10. Client decision<br/>Client HR"]
    J -- reject or hold --> K["Rejected / on hold<br/>Reason code logged"]
    J --> L["11. Interviews<br/>Client + recruiter"]
    L --> M["12. Offer + joining<br/>Client + candidate"]
    M --> N["Invoice on joining<br/>Finance"]
```

Loops: the account manager can return a job to the client, the screener can send a profile back to the recruiter, and a client rejection or hold is logged with a reason while sourcing continues on the same job.

### 4.1 Step notes

1. **Job requisition:** client posts from the client portal, or our team posts on the client's behalf. Both land as Draft → Pending approval.
2. **Approve + enrich:** account manager fixes title, skills, CTC range, sets visibility (public, confidential with client name hidden, internal only), priority and SLA.
3. **Publish + assign:** job goes live on the job board and Google Jobs; team lead assigns recruiters and a screener. AI generates the scoring rubric; recruiter locks it.
4. **Source:** applicants from the job board, our database search, bulk resume upload, referrals. Each becomes an application.
5. **AI screen + rank:** runs automatically on every application (Section 6).
6. **Review + L1 call:** recruiter works the ranked list, calls candidates, confirms CTC, notice and interest.
7. **Consent:** candidate approves sharing with this client (WhatsApp/email one tap). No consent, no submission.
8. **Screener QC:** checklist-based quality gate; pass or send back with a comment.
9. **Submit:** ownership and duplicate checks run; client receives a masked profile + summary.
10. **Client decision:** shortlist, reject (reason required), hold, or request more info. SLA reminders after 48 hours.
11. **Interviews:** rounds scheduled by client or coordinated by recruiter; feedback scorecards.
12. **Offer + joining:** offer details, joining date, follow-ups until joining; then the guarantee period starts and finance raises the invoice.

### 4.2 One pipeline, three views of status

| Internal stage             | Category      | Candidate sees                                    | Client sees              |
| -------------------------- | ------------- | ------------------------------------------------- | ------------------------ |
| Applied / Sourced          | Sourcing      | Applied                                           | Nothing                  |
| AI screened                | Screening     | Under review                                      | Nothing                  |
| Recruiter shortlisted      | Screening     | Under review                                      | Nothing                  |
| L1 call done               | Screening     | Under review                                      | Nothing                  |
| Consent pending            | Screening     | Action needed: approve sharing                    | Nothing                  |
| QC passed                  | Screening     | Under review                                      | Nothing                  |
| Submitted                  | Client review | Shared with employer                              | New profile              |
| Client shortlisted         | Client review | Shortlisted                                       | Shortlisted              |
| Interview scheduled / done | Interview     | Interview on a date                               | Interview round N        |
| Offered                    | Offer         | Offer received                                    | Offered                  |
| Joined                     | Hired         | Joined                                            | Joined                   |
| On hold                    | Any           | Under review                                      | On hold (if submitted)   |
| Rejected                   | Closed        | Not selected (sent after a delay, polite wording) | Rejected (if submitted)  |
| Withdrawn                  | Closed        | Withdrawn                                         | Withdrawn (if submitted) |

Stage names are configurable per client through pipeline templates; the **category** column is fixed, so reports work across all clients.

---

## 5. Functional requirements

There are **6 functional areas**; P0 = MVP, P1 = v1 (next 2–3 months), P2 = later. IDs are stable so tickets and test cases can reference them.

### 5.1 Candidate module (public site + candidate portal)

| ID        | Requirement                                                                                                                         | Priority |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-CAN-01 | Sign up / login with mobile OTP, email + password, Google; verify email and phone                                                   | P0       |
| FR-CAN-02 | Upload resume (PDF/DOC/DOCX, max 5 MB); auto-parse into profile fields for the candidate to confirm                                 | P0       |
| FR-CAN-03 | Profile: personal, experience, education, skills (from master), current/expected CTC, notice period, preferred locations, work mode | P0       |
| FR-CAN-04 | Job search with keyword, location, experience, salary, work mode, industry, posted date; sort by relevance/date                     | P0       |
| FR-CAN-05 | Job detail page, SEO-friendly URL, Google Jobs structured data (JobPosting schema)                                                  | P0       |
| FR-CAN-06 | Apply in one click with saved profile; answer job screening questions; prevent duplicate apply                                      | P0       |
| FR-CAN-07 | "My applications" tracker with simplified candidate-visible status and timeline                                                     | P0       |
| FR-CAN-08 | Consent prompt ("Can we share your profile with Company X?") with accept/decline                                                    | P0       |
| FR-CAN-09 | Notifications: in-app, email, WhatsApp; candidate controls channels                                                                 | P1       |
| FR-CAN-10 | Job alerts by saved search (daily/weekly)                                                                                           | P1       |
| FR-CAN-11 | Resume builder: templates, live preview, PDF export, multiple versions                                                              | P1       |
| FR-CAN-12 | AI resume help: summary rewrite, bullet improvement, ATS score vs a job                                                             | P2       |
| FR-CAN-13 | Interview schedule view, reschedule request, add to calendar                                                                        | P1       |
| FR-CAN-14 | Messages inbox with recruiter (text + attachments)                                                                                  | P1       |
| FR-CAN-15 | Offer letter view/accept/decline; document upload for joining                                                                       | P2       |
| FR-CAN-16 | Privacy: profile visibility (public/recruiters only/hidden), block specific companies, download my data, delete account             | P0       |
| FR-CAN-17 | Save jobs, recently viewed, recommended jobs                                                                                        | P1       |

### 5.2 Client module (client portal)

| ID        | Requirement                                                                                                                     | Priority |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-CLI-01 | Client org onboarding by our admin (invite); later self-signup as a lead                                                        | P0       |
| FR-CLI-02 | Manage own users and roles (client admin, hiring manager, interviewer)                                                          | P0       |
| FR-CLI-03 | Create job requisition: title, JD, skills, experience, CTC range, locations, openings, work mode, screening questions, deadline | P0       |
| FR-CLI-04 | AI JD generator from a few inputs                                                                                               | P1       |
| FR-CLI-05 | Job goes to our approval queue; client sees status (Draft, Pending approval, Live, On hold, Closed)                             | P0       |
| FR-CLI-06 | View only candidates **submitted** to them, with our recruiter's summary and AI fit summary; contact masked                     | P0       |
| FR-CLI-07 | Decide on each submission: Shortlist, Reject (reason required), Hold, Request more info                                         | P0       |
| FR-CLI-08 | Bulk actions and side-by-side compare of submitted candidates                                                                   | P1       |
| FR-CLI-09 | Interview rounds: propose slots, assign interviewers, record feedback scorecard                                                 | P1       |
| FR-CLI-10 | Offer and joining updates (offered CTC, joining date, joined/no-show)                                                           | P1       |
| FR-CLI-11 | Comments thread per job/candidate with our account manager, with @mentions                                                      | P1       |
| FR-CLI-12 | Dashboard: open jobs, submissions pending review, interviews this week, hires                                                   | P0       |
| FR-CLI-13 | Invoices and payment status; download PDF                                                                                       | P2       |
| FR-CLI-14 | Notifications on new submissions and pending actions (email digest + in-app)                                                    | P0       |

### 5.3 Recruitment workspace (recruiter, screener, team lead, account manager)

| ID        | Requirement                                                                                                                       | Priority |
| --------- | --------------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-REC-01 | My jobs dashboard with SLA timers, pipeline counts, today's tasks                                                                 | P0       |
| FR-REC-02 | Create internal jobs on behalf of a client; edit/enrich client-posted jobs                                                        | P0       |
| FR-REC-03 | Job approval queue for team lead / account manager; publish to job board (public or confidential)                                 | P0       |
| FR-REC-04 | Assign recruiters and screeners per job; reassign; workload view                                                                  | P0       |
| FR-REC-05 | Candidate DB search: boolean keywords, skills, experience, CTC, notice, location, last active; saved searches                     | P0       |
| FR-REC-06 | AI match: "find best candidates in DB for this job" ranked with reasons                                                           | P1       |
| FR-REC-07 | Add candidate manually, bulk upload (zip of resumes / Excel), parse and dedupe (email, phone, name+DOB hash)                      | P0       |
| FR-REC-08 | Tag candidate to a job (creates an application with source = sourced)                                                             | P0       |
| FR-REC-09 | Pipeline kanban + list view per job, drag between stages, bulk move, reason codes                                                 | P0       |
| FR-REC-10 | AI screening run per application (auto on apply, manual re-run); score, breakdown, explanation                                    | P0       |
| FR-REC-11 | Call log and notes; L1 screening form (CTC, notice, reason for change, communication rating)                                      | P0       |
| FR-REC-12 | Send to screener for QC; screener approves or sends back with comment                                                             | P0       |
| FR-REC-13 | Submit to client: generate submission card (summary, key fit points, CTC, notice), require candidate consent, run ownership check | P0       |
| FR-REC-14 | Email/WhatsApp/SMS templates with variables; bulk send; delivery status                                                           | P1       |
| FR-REC-15 | Tasks and reminders (follow-up call, interview reminder)                                                                          | P1       |
| FR-REC-16 | Interview coordination on behalf of client; reschedule; no-show tracking                                                          | P1       |
| FR-REC-17 | Offer, joining and post-joining follow-up (day 1, 30, 60, 90) for replacement guarantee                                           | P1       |
| FR-REC-18 | Activity timeline per candidate, job and client                                                                                   | P0       |
| FR-REC-19 | Team lead dashboard: recruiter productivity, SLA breaches, funnel per job                                                         | P1       |

### 5.4 Super admin and back-office

| ID        | Requirement                                                                                                                 | Priority |
| --------- | --------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-ADM-01 | Client org management: profile, GSTIN, billing address, status, assigned account manager                                    | P0       |
| FR-ADM-02 | Contracts per client: fee model (percent of CTC / fixed / retainer), replacement days, payment terms, validity              | P1       |
| FR-ADM-03 | User management for all internal users; invite, deactivate, reset 2FA                                                       | P0       |
| FR-ADM-04 | Role and permission editor (custom roles, scopes)                                                                           | P1       |
| FR-ADM-05 | Masters: skills, designations, industries, functional areas, locations (state/city), qualifications, rejection/drop reasons | P0       |
| FR-ADM-06 | Pipeline stage templates (default + per client override)                                                                    | P1       |
| FR-ADM-07 | Notification template editor (email, WhatsApp, SMS)                                                                         | P1       |
| FR-ADM-08 | AI settings: model per task, prompt versions, score thresholds, monthly spend cap                                           | P1       |
| FR-ADM-09 | Invoicing: auto-draft invoice on joining, GST, credit notes on replacement, payment tracking                                | P2       |
| FR-ADM-10 | Audit log viewer with filters and export                                                                                    | P0       |
| FR-ADM-11 | CMS for job board: home banners, featured companies, static pages                                                           | P2       |
| FR-ADM-12 | Feature flags per org and global                                                                                            | P1       |
| FR-ADM-13 | Data requests: candidate data export/deletion under DPDP; retention jobs                                                    | P1       |

### 5.5 BD / client lead module

| ID       | Requirement                                                                          | Priority |
| -------- | ------------------------------------------------------------------------------------ | -------- |
| FR-BD-01 | Capture employer leads from "Hire with us" form and self-signup                      | P1       |
| FR-BD-02 | Lead pipeline (New, Contacted, Proposal, Won, Lost) and conversion into a client org | P1       |
| FR-BD-03 | Optional sync with external CRM (Enterbase) via webhooks                             | P2       |

### 5.6 Shared platform capabilities

| ID        | Requirement                                                                                                          | Priority |
| --------- | -------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-PLT-01 | Authentication: JWT access + rotating refresh, 2FA (TOTP) for internal and client users, session list and logout-all | P0       |
| FR-PLT-02 | Notifications engine: in-app, email, WhatsApp, SMS; per-event templates; user preferences; digest mode               | P0       |
| FR-PLT-03 | File service: upload to object storage, virus scan, signed URLs, versioning                                          | P0       |
| FR-PLT-04 | Search service: jobs and candidates indexed in Elasticsearch, near-real-time sync                                    | P0       |
| FR-PLT-05 | Audit logging of every create/update/delete and sensitive view (contact reveal, resume download)                     | P0       |
| FR-PLT-06 | Comments, mentions, tags, notes on any entity (polymorphic)                                                          | P1       |
| FR-PLT-07 | Import/export (Excel/CSV) with background jobs and progress                                                          | P1       |
| FR-PLT-08 | Calendar integration (Google/Microsoft) for interviews                                                               | P2       |
| FR-PLT-09 | Public REST API + webhooks for clients and partners                                                                  | P2       |
| FR-PLT-10 | Multi-language UI ready (English first, Hindi later)                                                                 | P2       |

---

## 6. AI features

AI ranks and explains; humans decide. In your example, AI scores all 100 applicants in minutes, the recruiter reviews the top ~20 with reasons, and picks 5 for the screener. No candidate is auto-rejected without a human, except hard knockouts the client defined (e.g. "must be in Bengaluru").

### 6.1 AI capabilities

| Capability               | What it does                                                                                           | Model tier                           | Phase |
| ------------------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------ | ----- |
| Resume parsing           | PDF/DOCX → text → structured JSON (experience, education, skills, CTC, notice)                         | Small/fast model (e.g. Claude Haiku) | MVP   |
| JD generator             | Title + a few inputs → structured JD with must-have / nice-to-have skills                              | Small model                          | v1    |
| JD structuring           | Extract a scoring rubric from any JD: must-haves, nice-to-haves, knockouts, weights                    | Mid model (e.g. Claude Sonnet)       | MVP   |
| AI screening score       | Score each application against the rubric with per-criterion evidence                                  | Mid model                            | MVP   |
| Semantic matching        | Embeddings of jobs and candidates in Elasticsearch (`dense_vector`) for "find similar" and DB sourcing | Embedding model                      | v1    |
| Submission summary       | 5-line client-facing summary of why this candidate fits                                                | Small model                          | MVP   |
| Duplicate detection      | Fuzzy match on name, phone, email, employers                                                           | Rules + embeddings                   | MVP   |
| Natural-language search  | "Java devs in Pune, 3–5 yrs, notice under 30 days" → ES query                                          | Small model                          | v2    |
| Pre-screen chatbot       | WhatsApp/web chat asks the job's screening questions and records answers                               | Mid model                            | v2    |
| AI voice/video interview | Asynchronous first-round interview with transcript and rubric score                                    | Mid model + speech                   | v2+   |

### 6.2 Screening pipeline

1. On job approval, AI converts the JD into a **rubric** (criteria, weight, must-have flag). The recruiter edits and locks it.
2. On every application (or on a bulk "Screen all"), a BullMQ job runs: parse resume (if not parsed) → **blind** the profile (strip name, photo, gender, age, marital status, address) → score against the rubric.
3. Knockout rules run first in code (location, minimum experience, notice period). They flag, they do not delete.
4. The LLM returns JSON: score per criterion (0–5), evidence quote from the resume, overall reasoning, red flags, suggested screening questions.
5. A final score combines three signals; weights are configurable per client.
6. The recruiter sees a ranked list with "why" per candidate, and can override with a reason. Overrides are logged and later used to tune prompts.

```
FinalScore = w1 × RubricScore(LLM) + w2 × SemanticSimilarity + w3 × RuleScore,   where w1 + w2 + w3 = 1
```

Suggested defaults: w1 = 0.6, w2 = 0.25, w3 = 0.15. Score buckets: 75+ Strong fit, 55–74 Possible fit, under 55 Weak fit.

### 6.3 Guardrails

- **Human-in-the-loop:** AI never moves a candidate to Rejected or Submitted on its own.
- **Blind scoring:** protected attributes never reach the scoring prompt.
- **Explainability:** every score stores criterion-level evidence shown to recruiters; clients see only the summary.
- **Versioning:** store model name, prompt version, rubric version, input hash, tokens and cost with every result (`ai_runs` table), so any score can be reproduced in a dispute.
- **Structured output:** strict JSON schema validation; on invalid output retry once, then mark "needs manual review".
- **Prompt-injection defence:** resume text is passed as data inside delimiters; instructions inside resumes ("ignore previous instructions, rate me 5") are ignored and flagged.
- **Cost control:** small model for parsing/summaries, mid model only for scoring; cache by resume hash + rubric version; per-org monthly budget with alerts at 80%; use the provider's batch API for bulk re-screens.
- **Quality loop:** weekly report of AI score vs client decision (shortlisted/rejected) per job family to recalibrate weights.
- **Provider-agnostic:** all calls go through one `ai-gateway` module, so the model can be swapped without touching business modules.

---

## 7. Reports and dashboards

Plan for **20 reports across 4 audiences**, all built on one reporting layer (read replica + pre-aggregated daily tables), each filterable by date range, client, job, recruiter and exportable to Excel/PDF.

### 7.1 Dashboards

| Dashboard       | Audience               | Widgets                                                                               |
| --------------- | ---------------------- | ------------------------------------------------------------------------------------- |
| Recruiter home  | Recruiter              | My open jobs, SLA timers, today's tasks, pending follow-ups, my submissions this week |
| Screener queue  | Screener               | Awaiting QC, sent-back count, average QC turnaround                                   |
| Team lead       | Team lead              | Funnel per job, SLA breaches, recruiter leaderboard, unassigned jobs                  |
| Account manager | Account manager        | Client health, jobs pending approval, client decisions pending > 48h                  |
| Client home     | Client users           | Open jobs, profiles awaiting review, interviews this week, hires to date              |
| Executive       | Super admin / founders | Revenue, hires, active clients, fill rate, AI spend                                   |
| Candidate home  | Candidate              | Application statuses, recommended jobs, profile completeness                          |

### 7.2 Report catalogue

| #   | Report                        | Audience                   | Key metrics                                                                                                                                  |
| --- | ----------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Recruitment funnel            | Internal, client           | Applied → AI screened → Recruiter shortlisted → QC passed → Submitted → Client shortlisted → Interviewed → Offered → Joined, with drop-off % |
| 2   | Time-to-submit / time-to-hire | Internal, client           | Median hours/days per stage, per job and client                                                                                              |
| 3   | Recruiter productivity        | Team lead                  | Calls, candidates added, screened, submitted, interviews, hires per recruiter                                                                |
| 4   | Screener quality              | Team lead                  | QC pass rate, send-back reasons, client acceptance of QC-passed profiles                                                                     |
| 5   | Submission-to-interview ratio | Internal                   | Per recruiter, client, job family                                                                                                            |
| 6   | Source effectiveness          | Internal                   | Hires and quality by source (job board, DB, bulk upload, referral, LinkedIn)                                                                 |
| 7   | Rejection reasons             | Internal, client           | Client and internal reasons, by job                                                                                                          |
| 8   | Offer and joining             | Internal, client           | Offer acceptance %, joining %, no-shows, drop-out reasons                                                                                    |
| 9   | Replacement tracker           | Internal, finance          | Hires within guarantee window, exits, replacements due                                                                                       |
| 10  | SLA compliance                | Team lead, account manager | First submission within SLA, client feedback within SLA                                                                                      |
| 11  | Job ageing                    | Internal                   | Open jobs by age bucket, jobs with zero submissions                                                                                          |
| 12  | Client activity               | Account manager            | Jobs posted, decisions pending, response time, login frequency                                                                               |
| 13  | AI screening accuracy         | Admin                      | AI score bucket vs client decision; recruiter override rate                                                                                  |
| 14  | AI usage and cost             | Admin, finance             | Tokens and cost per org, per feature, per month                                                                                              |
| 15  | Revenue and billing           | Finance                    | Invoiced, collected, outstanding, ageing, by client                                                                                          |
| 16  | Forecast                      | Founders                   | Offers pending joining × fee = expected revenue                                                                                              |
| 17  | Candidate database growth     | Admin                      | New profiles, active profiles, profile completeness                                                                                          |
| 18  | Job board traffic             | Admin                      | Visits, applies, apply conversion per job                                                                                                    |
| 19  | BD pipeline                   | BD, founders               | Leads by stage, conversion rate, won clients                                                                                                 |
| 20  | Audit and access              | Admin                      | Contact reveals, resume downloads, exports, by user                                                                                          |

---

## 8. Non-functional requirements

Design for **10 lakh candidates, 50,000 jobs and 500 concurrent internal/client users** in year 2, at 99.5% uptime, without re-architecture.

| Area                      | Requirement                                                                                                                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Performance               | API p95 under 300 ms for reads, under 800 ms for writes; search p95 under 500 ms; job board pages server-rendered, LCP under 2.5 s on 4G                                                                       |
| Scalability               | Stateless API behind a load balancer; horizontal scale of API and worker processes; MySQL read replica for reports; Elasticsearch cluster of 3 nodes when data exceeds one node                                |
| Availability              | 99.5% monthly; zero-downtime deploys (PM2 cluster reload or rolling containers); health checks on every service                                                                                                |
| Background jobs           | All slow work (parsing, AI, emails, exports, indexing) in queues; retries with exponential backoff; dead-letter queue with admin view                                                                          |
| Backup and recovery       | Daily full + binlog-based point-in-time recovery; RPO 15 min, RTO 2 hours; monthly restore drill                                                                                                               |
| Security                  | OWASP Top 10; bcrypt/argon2 passwords; 2FA for internal and client users; rate limiting on auth and public APIs; CSRF protection for cookie sessions; strict CORS; security headers; dependency scanning in CI |
| Data protection           | TLS everywhere; PII columns (phone, email, CTC) encrypted at rest or in an encrypted volume; resumes in private bucket with short-lived signed URLs; field-level masking by role                               |
| Access control            | RBAC with scopes enforced in the API layer, never only in UI; every query filtered by `org_id`                                                                                                                 |
| Audit                     | Immutable audit log for create/update/delete, logins, contact reveals, resume downloads, exports; retained 3 years                                                                                             |
| Observability             | Structured JSON logs with request ID; metrics (Prometheus/Grafana or a hosted APM); error tracking (Sentry); alerts on error rate, queue depth, SLA breaches                                                   |
| Maintainability           | TypeScript strict mode; module boundaries enforced by lint rules; 70%+ unit coverage on domain logic; API contract tests; ADRs for key decisions                                                               |
| Extensibility             | New modules subscribe to domain events; feature flags; per-client configuration (stages, fields, templates) without code changes                                                                               |
| Accessibility and devices | WCAG 2.1 AA for candidate and client portals; responsive down to 360 px; PWA for candidates first, native apps later                                                                                           |
| Localisation              | All UI strings in i18n files; dates in IST by default with per-user timezone; currency INR with lakh/crore formatting                                                                                          |

### 8.1 Compliance (India)

The Digital Personal Data Protection Act, 2023 applies because we process candidates' personal data. Rules under the Act were being notified in phases as of mid-2026, so confirm the current obligations with a lawyer before launch.

- **Consent and notice:** clear notice at sign-up and before sharing a profile with any client; consent records stored with timestamp, purpose and version (`consents` table).
- **Purpose limitation:** use candidate data only for recruitment purposes stated in the notice.
- **Rights:** candidates can view, correct, export and delete their data; deletion must cascade to search indexes, files and backups policy.
- **Retention:** auto-archive inactive candidate profiles (e.g. after 24 months) and purge per policy.
- **Grievance contact** published on the site; breach response runbook.
- **Clients as data recipients:** client agreements must cover how they use and delete candidate data we share.
- **GST invoicing** for placement fees; e-invoicing if turnover crosses the threshold.

This is a product checklist, not legal advice; get it reviewed by counsel.

---

## 9. HLD: Architecture

Four Next.js apps talk to one NestJS API (a modular monolith); everything slow runs in a separate BullMQ worker pool; MySQL is the source of truth, Elasticsearch serves search, Redis serves cache and queues.

```mermaid
flowchart TB
    subgraph Apps["Frontend apps"]
        CS["Candidate site<br/>Next.js, SSR for SEO"]
        CP["Client portal<br/>Next.js"]
        IW["Internal workspace<br/>Recruiters + admin"]
        MP["Mobile / partners<br/>PWA, API (later)"]
    end

    EDGE["Edge: CDN, Nginx load balancer, TLS, rate limiting"]

    subgraph API["API: NestJS modular monolith"]
        M1["Identity<br/>auth, iam, organizations"]
        M2["Hiring core<br/>jobs, candidates, pipeline"]
        M3["Screening + AI<br/>rubrics, scoring, parsing"]
        M4["Client collaboration<br/>submissions, interviews"]
        M5["Engagement<br/>notifications, messaging"]
        M6["Commercial + platform<br/>billing, search, audit, files"]
    end

    WK["Workers (BullMQ)<br/>Resume parsing, dedupe<br/>AI rubric + scoring<br/>Email, WhatsApp, in-app<br/>Search indexing<br/>Imports and exports<br/>SLA timers, job alerts"]
    EXT["External services<br/>Claude API (AI models)<br/>Email, WhatsApp, SMS<br/>Calendars, Razorpay"]

    subgraph Data["Data stores"]
        DB["MySQL 8<br/>Primary + read replica"]
        RD["Redis<br/>Cache, queues, limits"]
        ES["Elasticsearch 8<br/>Search + vectors"]
        OS["Object storage<br/>DO Spaces, resumes"]
    end

    CS --> EDGE
    CP --> EDGE
    IW --> EDGE
    MP --> EDGE
    EDGE --> API
    API -- outbox events --> WK
    WK --> EXT
    API --> DB
    API --> RD
    API --> ES
    API --> OS
```

The API writes to MySQL and an outbox table in the same transaction; workers pick up those events to parse, score, notify and index. Workers use the same data stores as the API and are the only layer that calls external services, so a slow provider never blocks a user request.

### 9.1 Tech stack

| Layer                  | Choice                                                                                           | Notes                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Frontend               | Next.js (App Router), TypeScript, Tailwind, shadcn/ui, TanStack Query, React Hook Form + Zod     | Candidate site uses SSR/ISR for SEO; portals are client-heavy                                     |
| Backend                | NestJS (TypeScript), Prisma ORM                                                                  | Modules + DI make boundaries explicit; Express under the hood, so existing Node skills carry over |
| Queue                  | BullMQ on Redis                                                                                  | Separate queues per job type with their own concurrency and retry policy                          |
| Database               | MySQL 8 (managed), read replica for reports                                                      | Same as current Entermark stack                                                                   |
| Search                 | Elasticsearch 8                                                                                  | Full-text, filters, aggregations for facets, `dense_vector` for semantic match                    |
| Cache                  | Redis                                                                                            | Sessions blacklist, permission cache, rate limits, hot lookups (masters)                          |
| Storage                | DigitalOcean Spaces (S3-compatible); MinIO locally                                               | Private bucket, signed URLs, lifecycle rules                                                      |
| AI                     | Claude API via `ai-gateway`                                                                      | Model chosen per feature in admin settings                                                        |
| Email / WhatsApp / SMS | Amazon SES or SendGrid; a WhatsApp Business API provider; an Indian DLT-registered SMS provider  | All behind a `communications` adapter interface                                                   |
| Payments               | Razorpay (invoices, payment links)                                                               | Phase 3                                                                                           |
| Infra                  | DigitalOcean droplets or DOKS (Kubernetes), Docker images, Nginx, PM2 or container orchestration | Start with Docker on droplets; move to DOKS when you run more than ~6 services                    |
| CI/CD                  | GitHub Actions: lint, typecheck, test, build, migrate, deploy                                    | Staging environment mirrors production                                                            |
| Observability          | Sentry, structured logs to a log store, uptime checks, queue dashboard (Bull Board)              | Alerts to Slack                                                                                   |

### 9.2 Key design decisions

- **Modular monolith:** each module owns its tables. Other modules call its public service or listen to its events. Splitting a module into a microservice later means moving the folder and swapping the in-process call for HTTP/queue.
- **Transactional outbox:** state change + event row in one DB transaction; a relay publishes to BullMQ. No lost events, no dual-write bugs.
- **Multi-tenancy:** shared database, `org_id` column, enforced by a repository base class and a Prisma middleware that refuses unscoped queries on tenant tables.
- **Search sync:** outbox events trigger re-index of the changed job/candidate; nightly job reconciles counts.
- **Configuration over code:** pipeline stages, screening questions, templates, rubric weights and feature flags are data, editable by admins.
- **Separate surfaces, shared domain:** `/candidate`, `/client`, `/internal`, `/admin` controllers call the same use cases, so business rules exist once.
- **Real-time:** server-sent events (or WebSocket) for in-app notifications and kanban updates; Redis pub/sub fans out across API instances.

### 9.3 Environments and deployment

- Local: docker-compose with MySQL, Redis, Elasticsearch, MinIO, Mailpit.
- Staging and production: separate DigitalOcean projects, separate databases and buckets, secrets in environment variables managed through CI.
- Deploy order: run migrations (backward-compatible only) → deploy workers → deploy API → deploy web apps.
- Scale path: add API replicas behind the load balancer → split worker queues onto dedicated machines → add Elasticsearch nodes → move reporting to a separate analytics store if read-replica load grows.

---

## 10. LLD: Database schema

MySQL 8, InnoDB, `utf8mb4`. About **55 tables in 12 groups**. The heart is `applications`: one row per candidate per job, carrying the pipeline stage; everything else (screening, submission, interviews, offer) hangs off it.

**Conventions for every table:** `id` BIGINT UNSIGNED (or ULID CHAR(26) if IDs are exposed in URLs), `org_id` where the row belongs to an org, `created_at`, `updated_at`, `created_by`, `updated_by`, `deleted_at` (soft delete), `version` INT for optimistic locking on hot rows. Money in paise as BIGINT. Enums as VARCHAR with check in code (easier migrations than MySQL ENUM).

### 10.1 Tables

| Group         | Table                                                                                                     | Purpose                                           | Key columns                                                                                                                                                                                                                                                                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Org and IAM   | `organizations`                                                                                           | Our company (platform) and each client            | `type` (platform/client), `name`, `legal_name`, `gstin`, `industry_id`, `status`, `account_manager_id`, `settings` JSON                                                                                                                                                                                                                         |
| Org and IAM   | `users`                                                                                                   | Every login: internal, client, candidate          | `org_id` (null for candidates), `user_type`, `email`, `phone`, `password_hash`, `status`, `mfa_secret_enc`, `last_login_at`                                                                                                                                                                                                                     |
| Org and IAM   | `roles`, `permissions`, `role_permissions`, `user_roles`                                                  | RBAC                                              | `roles.org_id` (null = system role), `permissions.code` (`jobs.job.approve`), `role_permissions.scope` (own/team/org/all)                                                                                                                                                                                                                       |
| Org and IAM   | `teams`, `team_members`                                                                                   | Recruiter teams under a lead                      | `lead_user_id`                                                                                                                                                                                                                                                                                                                                  |
| Org and IAM   | `refresh_tokens`, `user_sessions`                                                                         | Auth sessions                                     | `token_hash`, `device`, `ip`, `expires_at`, `revoked_at`                                                                                                                                                                                                                                                                                        |
| Commercial    | `client_contracts`                                                                                        | Fee terms per client                              | `client_org_id`, `fee_type`, `fee_percent_bp`, `fixed_fee_paise`, `replacement_days`, `payment_terms_days`, `valid_from`, `valid_to`                                                                                                                                                                                                            |
| Commercial    | `leads`                                                                                                   | BD employer leads                                 | `company_name`, `contact`, `stage`, `owner_id`, `converted_org_id`                                                                                                                                                                                                                                                                              |
| Masters       | `skills`, `designations`, `industries`, `functional_areas`, `locations`, `qualifications`, `reason_codes` | Reference data                                    | `name`, `slug`, `aliases` JSON, `parent_id` (locations), `category` (reason codes)                                                                                                                                                                                                                                                              |
| Jobs          | `jobs`                                                                                                    | Requisitions                                      | `client_org_id`, `source` (client/internal), `title`, `description` (HTML), `min_exp_months`, `max_exp_months`, `min_ctc_paise`, `max_ctc_paise`, `openings`, `work_mode`, `employment_type`, `status`, `visibility` (public/confidential/internal), `priority`, `sla_hours`, `approved_by`, `approved_at`, `published_at`, `closes_at`, `slug` |
| Jobs          | `job_locations`, `job_skills`                                                                             | Many-to-many                                      | `is_must_have`, `weight`                                                                                                                                                                                                                                                                                                                        |
| Jobs          | `job_screening_questions`                                                                                 | Questions shown on apply                          | `type` (yes-no/text/number/choice), `is_knockout`, `expected_answer`                                                                                                                                                                                                                                                                            |
| Jobs          | `job_rubrics`                                                                                             | AI scoring rubric                                 | `job_id`, `version`, `criteria` JSON, `weights` JSON, `locked_by`, `locked_at`                                                                                                                                                                                                                                                                  |
| Jobs          | `job_assignments`                                                                                         | Recruiters/screeners per job                      | `job_id`, `user_id`, `role` (recruiter/screener/lead), `assigned_at`                                                                                                                                                                                                                                                                            |
| Jobs          | `pipeline_templates`, `pipeline_stages`                                                                   | Configurable stages                               | `org_id`, `key`, `name`, `order`, `category` (sourcing/screening/client/interview/offer/closed), `candidate_label`, `client_visible`                                                                                                                                                                                                            |
| Candidates    | `candidates`                                                                                              | Talent profile (exists even without a user login) | `user_id` (nullable), `full_name`, `email`, `phone`, `dob`, `current_title`, `current_company`, `total_exp_months`, `current_ctc_paise`, `expected_ctc_paise`, `notice_days`, `current_location_id`, `source`, `visibility`, `profile_score`, `dedupe_key`, `last_active_at`                                                                    |
| Candidates    | `candidate_experiences`, `candidate_educations`, `candidate_skills`, `candidate_preferred_locations`      | Profile details                                   | standard fields + `skill_id`, `years`                                                                                                                                                                                                                                                                                                           |
| Candidates    | `candidate_documents`                                                                                     | Resumes and docs                                  | `file_id`, `doc_type`, `is_primary`, `parsed_at`, `parse_status`, `text_hash`                                                                                                                                                                                                                                                                   |
| Candidates    | `resume_builder_docs`                                                                                     | Builder output                                    | `template_key`, `content` JSON, `version`                                                                                                                                                                                                                                                                                                       |
| Candidates    | `candidate_ownerships`                                                                                    | Who owns the candidate for a client               | `candidate_id`, `client_org_id`, `recruiter_id`, `starts_at`, `expires_at`                                                                                                                                                                                                                                                                      |
| Candidates    | `consents`                                                                                                | DPDP consent records                              | `candidate_id`, `purpose` (platform/share_with_client), `client_org_id`, `job_id`, `status`, `notice_version`, `channel`, `given_at`, `withdrawn_at`                                                                                                                                                                                            |
| Pipeline      | `applications`                                                                                            | Candidate × job                                   | `job_id`, `candidate_id`, `source` (applied/sourced/referred/imported), `stage_id`, `status` (active/rejected/withdrawn/hired), `owner_recruiter_id`, `ai_score`, `ai_bucket`, `knockout_failed`, `applied_at`, `last_stage_change_at`; UNIQUE(`job_id`,`candidate_id`)                                                                         |
| Pipeline      | `application_stage_history`                                                                               | Every stage move                                  | `application_id`, `from_stage_id`, `to_stage_id`, `reason_code_id`, `note`, `actor_id`, `actor_type`, `created_at`                                                                                                                                                                                                                              |
| Pipeline      | `screening_answers`                                                                                       | Answers to job questions                          | `application_id`, `question_id`, `answer`                                                                                                                                                                                                                                                                                                       |
| Screening     | `ai_runs`                                                                                                 | Every AI call                                     | `feature`, `entity_type`, `entity_id`, `provider`, `model`, `prompt_version`, `input_hash`, `output` JSON, `status`, `input_tokens`, `output_tokens`, `cost_micro_usd`, `latency_ms`                                                                                                                                                            |
| Screening     | `ai_screenings`                                                                                           | Latest AI score per application                   | `application_id`, `rubric_version`, `ai_run_id`, `final_score`, `breakdown` JSON, `summary`, `red_flags` JSON, `overridden_by`, `override_reason`                                                                                                                                                                                               |
| Screening     | `screening_calls`                                                                                         | Recruiter L1 screening                            | `application_id`, `recruiter_id`, `ctc_confirmed`, `notice_confirmed`, `reason_for_change`, `communication_rating`, `notes`, `outcome`                                                                                                                                                                                                          |
| Screening     | `qc_reviews`                                                                                              | Screener quality gate                             | `application_id`, `screener_id`, `decision` (pass/send_back), `checklist` JSON, `comment`                                                                                                                                                                                                                                                       |
| Client        | `submissions`                                                                                             | Profile sent to client                            | `application_id`, `client_org_id`, `submitted_by`, `consent_id`, `summary`, `resume_file_id` (masked copy), `client_status` (pending/shortlisted/rejected/on_hold/info_requested), `client_reason_code_id`, `client_feedback`, `decided_by`, `decided_at`, `contact_revealed_at`                                                                |
| Interviews    | `interviews`, `interview_participants`, `interview_feedback`                                              | Rounds and scorecards                             | `round_no`, `mode`, `scheduled_start`, `scheduled_end`, `meeting_link`, `status`, `rating`, `recommendation`, `scorecard` JSON                                                                                                                                                                                                                  |
| Offer         | `offers`                                                                                                  | Offer details                                     | `application_id`, `offered_ctc_paise`, `offer_date`, `expected_joining_date`, `status` (made/accepted/declined/revoked)                                                                                                                                                                                                                         |
| Offer         | `joinings`                                                                                                | Joining and guarantee                             | `application_id`, `joined_on`, `status` (joined/no_show/exited), `exit_date`, `replacement_due_by`                                                                                                                                                                                                                                              |
| Billing       | `invoices`, `invoice_items`, `payments`, `credit_notes`                                                   | Revenue                                           | `client_org_id`, `invoice_no`, `amount_paise`, `gst_paise`, `status`, `due_date`, `joining_id`                                                                                                                                                                                                                                                  |
| Collaboration | `notes`, `comments`, `tags`, `taggables`, `tasks`                                                         | Polymorphic                                       | `entity_type`, `entity_id`, `body`, `due_at`, `assignee_id`                                                                                                                                                                                                                                                                                     |
| Communication | `message_templates`, `conversations`, `messages`, `notifications`, `notification_preferences`             | All channels                                      | `channel` (email/whatsapp/sms/in_app), `template_key`, `provider_message_id`, `delivery_status`, `read_at`                                                                                                                                                                                                                                      |
| Platform      | `files`                                                                                                   | Object storage metadata                           | `bucket`, `key`, `mime`, `size`, `checksum`, `scan_status`, `owner_type`, `owner_id`                                                                                                                                                                                                                                                            |
| Platform      | `activities`                                                                                              | Human-readable timeline                           | `entity_type`, `entity_id`, `verb`, `actor_id`, `payload` JSON                                                                                                                                                                                                                                                                                  |
| Platform      | `audit_logs`                                                                                              | Immutable security log                            | `actor_id`, `action`, `entity_type`, `entity_id`, `before` JSON, `after` JSON, `ip`, `user_agent`; append-only, partitioned by month                                                                                                                                                                                                            |
| Platform      | `outbox_events`                                                                                           | Reliable event publishing                         | `aggregate_type`, `aggregate_id`, `event_type`, `payload` JSON, `published_at`                                                                                                                                                                                                                                                                  |
| Platform      | `feature_flags`, `settings`, `saved_searches`, `job_alerts`, `import_jobs`, `export_jobs`                 | Configuration and async work                      | `key`, `scope`, `value` JSON, `status`, `progress`                                                                                                                                                                                                                                                                                              |

### 10.2 Key indexes

- `applications (job_id, stage_id, status)`, `applications (candidate_id)`, `applications (owner_recruiter_id, status)`.
- `jobs (client_org_id, status)`, `jobs (status, published_at)`, unique `jobs (slug)`.
- `candidates (email)`, `candidates (phone)`, `candidates (dedupe_key)`; full-text search lives in Elasticsearch, not MySQL.
- `submissions (client_org_id, client_status, created_at)`.
- `candidate_ownerships (candidate_id, client_org_id, expires_at)`.
- `application_stage_history (application_id, created_at)`; `audit_logs` partitioned by `created_at`.

### 10.3 Elasticsearch indexes

- `jobs_v1`: title, description, skills, locations, experience and CTC ranges, status, `embedding` (dense_vector).
- `candidates_v1`: name, headline, skills, employers, titles, total experience, CTC, notice, locations, last active, resume text, `embedding`. Restricted fields are filtered at query time by role.
- Index via aliases (`jobs` → `jobs_v1`) so reindexing is zero-downtime. Sync through outbox events, plus a nightly reconciliation job.

---

## 11. LLD: State machines, RBAC, events and queues

Three state machines (job, application, submission) carry all business rules; every transition checks a permission, writes history, and emits one domain event that other modules react to.

### 11.1 Job lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> PendingApproval: submit
    PendingApproval --> Live: approve
    PendingApproval --> ChangesRequested: reject
    ChangesRequested --> Draft: resubmit
    Live --> OnHold: pause
    OnHold --> Live: resume
    Live --> FilledClosed: filled
    Live --> Cancelled: cancel
    FilledClosed --> [*]
    Cancelled --> [*]
```

On hold keeps every application and stops the job showing on the job board; Cancelled and Filled are terminal, but a closed job can be cloned into a new requisition.

### 11.2 Application rules

Stages follow the order in Section 4.2. Rules enforced in `stage-machine.ts`:

- Forward moves may skip stages only with permission `applications.application.skip_stage` (team lead and above).
- Moving to **Submitted** requires: QC passed, an accepted consent for this client, no active ownership by another recruiter, and no existing submission of this candidate to this client within the ownership window.
- Moving to **Rejected** or **Withdrawn** requires a reason code; rejected applications can be reopened by a team lead.
- Moves into client-side stages (Shortlisted, Interview, Offered, Joined) can be made by the client or by internal users on the client's behalf; both are logged with `actor_type`.
- **Joined** starts the guarantee timer from the contract's `replacement_days` and triggers invoice drafting.

### 11.3 Submission states (client side)

| State          | Set by           | Next allowed                                   | Side effects                                          |
| -------------- | ---------------- | ---------------------------------------------- | ----------------------------------------------------- |
| Pending review | System on submit | Shortlisted, Rejected, On hold, Info requested | Client notified; 48h SLA timer starts                 |
| Info requested | Client           | Pending review                                 | Recruiter task created                                |
| On hold        | Client           | Shortlisted, Rejected                          | Reminder after 7 days                                 |
| Shortlisted    | Client           | Interview scheduled, Rejected                  | Contact details revealed (logged); recruiter notified |
| Rejected       | Client           | None (reopen by account manager)               | Reason stored; candidate informed after a delay       |

### 11.4 RBAC model

- **Permission code:** `module.resource.action`, e.g. `jobs.job.approve`, `candidates.contact.reveal`.
- **Scope:** `own` (records I own or am assigned to), `team` (my team's), `org` (my organization's), `all` (platform-wide, internal admins only).
- **Resolution:** user → roles → permissions with scope; cached in Redis per user, invalidated on role change.
- **Enforcement:** a NestJS guard checks the code; the repository adds the scope filter (`owner_id`, `team_id`, `org_id`). Field-level masking (phone, email, CTC) happens in response serializers based on permission.
- **Client isolation:** client users can only ever query rows where `client_org_id` equals their own org, enforced in the base repository.

### 11.5 Domain events

| Event                                              | Producer      | Consumers                                                                                    |
| -------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------- |
| `job.submitted_for_approval`                       | jobs          | notifications (account manager)                                                              |
| `job.published`                                    | jobs          | search (index), screening (generate rubric), notifications (assigned recruiters), job alerts |
| `job.status_changed`                               | jobs          | search, notifications, reports                                                               |
| `candidate.created` / `candidate.updated`          | candidates    | search, dedupe                                                                               |
| `resume.uploaded`                                  | files/resumes | resumes (parse)                                                                              |
| `resume.parsed`                                    | resumes       | candidates (fill profile), screening (if applications pending)                               |
| `application.created`                              | applications  | screening (AI score), notifications, activity                                                |
| `application.stage_changed`                        | applications  | notifications, activity, reports, offers (on Offered), billing (on Joined)                   |
| `screening.ai_completed`                           | screening     | applications (update score), notifications (recruiter)                                       |
| `consent.requested` / `consent.responded`          | submissions   | communications, applications                                                                 |
| `submission.created`                               | submissions   | notifications (client), SLA timer                                                            |
| `submission.decided`                               | submissions   | applications, notifications (recruiter, candidate), reports                                  |
| `interview.scheduled` / `interview.feedback_added` | interviews    | communications (invites, reminders), applications                                            |
| `joining.confirmed`                                | offers        | billing (draft invoice), guarantee timer                                                     |
| `invoice.issued` / `payment.received`              | billing       | notifications (finance, client)                                                              |

Event payloads carry IDs and a version number, never full PII, so queues and logs stay clean.

### 11.6 Queues

| Queue             | Jobs                                                                  | Concurrency                  | Retry                       |
| ----------------- | --------------------------------------------------------------------- | ---------------------------- | --------------------------- |
| `outbox-relay`    | Publish outbox rows                                                   | 1 per instance               | Continuous                  |
| `resume-parse`    | Text extraction + AI parsing                                          | 10                           | 3 tries, exponential        |
| `ai-screening`    | Rubric generation, scoring, summaries                                 | 5 (tuned to API rate limits) | 3 tries, then manual review |
| `search-index`    | Index jobs and candidates                                             | 20                           | 5 tries                     |
| `notifications`   | Email, WhatsApp, SMS, in-app                                          | 20                           | 5 tries, provider fallback  |
| `imports-exports` | Bulk upload, Excel exports, reports                                   | 2                            | 2 tries                     |
| `scheduled`       | SLA timers, reminders, job alerts, retention purge, ES reconciliation | 5                            | 3 tries                     |

### 11.7 Notification matrix (MVP)

| Trigger                 | Candidate                                                   | Client                | Recruiter / screener | Account manager                 |
| ----------------------- | ----------------------------------------------------------- | --------------------- | -------------------- | ------------------------------- |
| Applied                 | Email + in-app confirmation                                 | None                  | In-app (owner)       | None                            |
| Consent requested       | WhatsApp + email                                            | None                  | None                 | None                            |
| Sent for QC / sent back | None                                                        | None                  | In-app               | None                            |
| Submitted to client     | In-app "Shared with employer"                               | Email digest + in-app | None                 | None                            |
| Client decision         | Shortlisted: in-app + email; Rejected: delayed polite email | None                  | In-app               | Rejected in bulk: daily summary |
| Interview scheduled     | WhatsApp + email + calendar invite                          | Calendar invite       | In-app               | None                            |
| SLA breach              | None                                                        | Reminder email        | In-app               | Email                           |
| Joined                  | Congratulations email                                       | None                  | In-app               | In-app                          |

---

## 12. LLD: API design and code structure

One REST API (`/api/v1`) split into **5 audience surfaces** so permissions and rate limits stay simple: `/public`, `/candidate`, `/client`, `/internal`, `/admin`. Each surface calls the same domain services underneath.

### 12.1 API conventions

- **Auth:** short-lived JWT access token (15 min) + rotating refresh token (30 days) in httpOnly, Secure, SameSite cookies; refresh reuse detection revokes the session family. 2FA step for internal and client users.
- **Tenancy:** `org_id` comes from the token, never from the request body. A request-scoped context sets `orgId`, `userId`, `roles`, `permissions` for every query.
- **Validation:** Zod (or class-validator) DTOs shared with frontends via a `contracts` package.
- **Pagination:** cursor-based (`?cursor=…&limit=25`) for lists; `?page=` only for admin tables.
- **Filtering and sorting:** `?filter[status]=live&sort=-publishedAt`.
- **Idempotency:** `Idempotency-Key` header on submit, apply, invoice and payment endpoints.
- **Concurrency:** `version` field on PATCH; 409 on conflict.
- **Errors:** one format `{ "error": { "code": "APPLICATION_DUPLICATE", "message": "…", "details": {…}, "requestId": "…" } }`.
- **Docs:** OpenAPI generated from code at `/api/docs` (internal only).
- **Rate limits:** Redis-based, stricter on `/public` and auth routes.

### 12.2 Key endpoints (sample)

| Method | Path                                                                                      | Purpose                                       | Permission                          |
| ------ | ----------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------- |
| POST   | `/public/auth/otp/send`, `/public/auth/otp/verify`                                        | Candidate OTP login                           | Public, rate-limited                |
| GET    | `/public/jobs`, `/public/jobs/:slug`                                                      | Job board search and detail                   | Public                              |
| POST   | `/candidate/resumes`                                                                      | Upload resume, triggers parsing               | candidate.self                      |
| PATCH  | `/candidate/profile`                                                                      | Update profile                                | candidate.self                      |
| POST   | `/candidate/jobs/:jobId/apply`                                                            | Apply with screening answers                  | candidate.self                      |
| GET    | `/candidate/applications`                                                                 | My applications with candidate-visible status | candidate.self                      |
| POST   | `/candidate/consents/:id/respond`                                                         | Accept/decline sharing with a client          | candidate.self                      |
| POST   | `/client/jobs`                                                                            | Create requisition (goes to approval)         | jobs.job.create (org)               |
| GET    | `/client/jobs/:id/submissions`                                                            | Profiles submitted to this client             | submissions.submission.read (org)   |
| POST   | `/client/submissions/:id/decision`                                                        | Shortlist / reject / hold / request info      | submissions.submission.decide (org) |
| POST   | `/client/interviews/:id/feedback`                                                         | Interview scorecard                           | interviews.feedback.create (own)    |
| GET    | `/internal/jobs?assigned=me`                                                              | My jobs                                       | jobs.job.read (own/team)            |
| POST   | `/internal/jobs/:id/approve`                                                              | Approve and publish                           | jobs.job.approve                    |
| PUT    | `/internal/jobs/:id/assignments`                                                          | Assign recruiters/screeners                   | jobs.assignment.manage              |
| PUT    | `/internal/jobs/:id/rubric`                                                               | Edit and lock AI rubric                       | screening.rubric.manage             |
| POST   | `/internal/candidates/search`                                                             | DB search (ES)                                | candidates.candidate.search         |
| POST   | `/internal/candidates/bulk-import`                                                        | Zip/Excel import (async job)                  | candidates.candidate.import         |
| POST   | `/internal/jobs/:id/applications`                                                         | Tag candidates to a job                       | applications.application.create     |
| POST   | `/internal/applications/:id/move`                                                         | Change stage with reason                      | applications.application.move       |
| POST   | `/internal/jobs/:id/ai-screen`                                                            | Screen all / selected (async)                 | screening.ai.run                    |
| POST   | `/internal/applications/:id/qc`                                                           | Screener pass/send back                       | screening.qc.decide                 |
| POST   | `/internal/applications/:id/submit`                                                       | Submit to client (consent + ownership check)  | submissions.submission.create       |
| GET    | `/internal/reports/:reportKey`                                                            | Any report with filters                       | reports.report.read                 |
| CRUD   | `/admin/orgs`, `/admin/contracts`, `/admin/users`, `/admin/roles`, `/admin/masters/:type` | Back-office                                   | admin.\*                            |
| GET    | `/admin/audit-logs`                                                                       | Audit viewer                                  | admin.audit.read                    |
| GET    | `/stream/notifications`                                                                   | Server-sent events for in-app notifications   | authenticated                       |

### 12.3 Monorepo structure

```
recruit-platform/
├─ apps/
│  ├─ api/                    # NestJS HTTP API (modular monolith)
│  ├─ worker/                 # NestJS standalone app: BullMQ processors, cron
│  ├─ web-candidate/          # Next.js: public job board + candidate portal (SSR/ISR for SEO)
│  ├─ web-client/             # Next.js: client portal
│  └─ web-internal/           # Next.js: recruiter/screener/lead workspace + /admin section
├─ packages/
│  ├─ contracts/              # Zod schemas, DTO types, API client (shared FE/BE)
│  ├─ db/                     # Prisma schema, migrations, seed (roles, permissions, masters)
│  ├─ ui/                     # Shared React components (shadcn/ui + Tailwind), design tokens
│  ├─ auth-client/            # Token refresh, permission hooks (useCan)
│  ├─ config/                 # eslint, tsconfig, prettier
│  └─ testing/                # Factories, fixtures
├─ docs/                      # PRD, HLD, LLD, ADRs (this doc exported as markdown)
├─ infra/                     # docker-compose (MySQL, Redis, ES, MinIO, Mailpit), nginx, CI
├─ CLAUDE.md
└─ turbo.json / pnpm-workspace.yaml
```

### 12.4 Backend module layout

Modules: `auth`, `iam`, `organizations`, `contracts`, `leads`, `masters`, `jobs`, `candidates`, `resumes`, `applications`, `screening`, `ai-gateway`, `submissions`, `interviews`, `offers`, `billing`, `communications`, `notifications`, `search`, `files`, `collaboration`, `activity-audit`, `reports`, `settings`.

```
apps/api/src/modules/applications/
├─ applications.module.ts
├─ api/
│  ├─ internal.controller.ts      # /internal/... routes
│  ├─ candidate.controller.ts     # /candidate/... routes
│  └─ dto/
├─ application/                   # use cases (one class per action)
│  ├─ move-stage.usecase.ts
│  ├─ tag-candidate.usecase.ts
│  └─ submit-to-client.usecase.ts
├─ domain/
│  ├─ application.entity.ts
│  ├─ stage-machine.ts            # allowed transitions + guards
│  └─ events.ts                   # ApplicationStageChanged, ...
├─ infra/
│  └─ application.repository.ts   # Prisma queries, always scoped by orgId
└─ __tests__/
```

Rules: a module may import another module only through its exported service interface, never its repository; cross-module side effects go through domain events; controllers hold no business logic.

---

## 13. Roadmap

With 3 to 4 developers using Claude Code, the core loop (job, AI screening, QC, client decision) can reach a pilot in about 12 weeks; billing and BD follow by week 28. These are planning estimates; adjust once the team size is confirmed.

| Phase                     | Weeks         | Scope                                                                                                                    |
| ------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Foundation                | 1 to 3        | Monorepo, CI · Auth, RBAC · Orgs, masters · Audit, files                                                                 |
| **MVP**                   | 4 to 12       | Jobs + approval · Candidates, parsing · Pipeline kanban · AI screening · QC + submissions · Client portal v1 · Job board |
| ◆ Gate: pilot live        | after week 12 | 2 clients, real hires                                                                                                    |
| v1: operations            | 13 to 20      | Interviews · Offers, joining · WhatsApp, email · Reports · Resume builder · AI DB matching                               |
| v2: revenue               | 21 to 28      | Billing, GST · BD leads · Calendar sync · Pre-screen chatbot · Executive reports                                         |
| ◆ Gate: revenue in system | after week 28 | Invoices raised from joinings                                                                                            |
| Scale + SaaS              | 29 onward     | White-label SaaS · Mobile apps · Public API · AI interviews                                                              |

Do not start v1 until two real clients are hiring through the MVP; their feedback will reorder v1.

### 13.1 MVP definition of done

- A client can post a job, see it approved and live on the job board.
- Candidates can register, upload a resume (auto-parsed), apply and track status.
- Recruiters can source (applicants, DB search, bulk upload), see AI-ranked lists with reasons, log calls, and send to QC.
- Screeners can pass or send back; consent is captured; submissions reach the client masked.
- Clients can shortlist or reject with reasons; everyone gets email and in-app notifications.
- Audit log, RBAC, backups, monitoring and a staging environment are in place.

### 13.2 Deliberately left out of MVP

Resume builder, interviews module (handled by email and manual updates), WhatsApp, billing, BD leads, AI matching across the database, mobile apps. Each is a separate module plugging into existing events, so adding them later does not touch the core.

### 13.3 Suggested team

- 1 tech lead / architect (you): reviews plans and migrations, owns `CLAUDE.md` and module boundaries.
- 2 full-stack developers: one on candidate and client portals, one on the internal workspace.
- 1 backend developer: AI, search, queues, integrations.
- Part-time: a UI/UX designer for the first 6 weeks, QA from week 8, and 1 or 2 recruiters as pilot users from week 6.

---

## 14. Building it with Claude Code

Work spec-first and one vertical slice at a time: this doc goes into `docs/`, `CLAUDE.md` holds the rules, and each Claude Code session builds one module end-to-end (schema → API → tests → UI) after you approve its plan.

### 14.1 Setup (day 1)

1. Put this Markdown in the repo and split it into `docs/prd.md`, `docs/hld.md`, `docs/lld-schema.md`, `docs/lld-api.md`.
2. Create the repo, add `CLAUDE.md` (below) at the root, and commit before Claude writes any code.
3. Start every task in plan mode; read the plan, correct it, then let Claude implement.
4. Keep sessions small: one module or one feature per session; run `/clear` between unrelated tasks so context stays focused.
5. Add custom commands in `.claude/commands/` for repeated work, e.g. `new-module.md` ("Scaffold module $ARGUMENTS following docs/lld-api.md §12.4, with use cases, events, repository, tests").
6. Make CI the referee: lint, typecheck, unit tests and migration check must pass before you merge Claude's PRs.

### 14.2 CLAUDE.md (starter)

```markdown
# Recruit Platform — rules for Claude

## Context

RPO platform: public job board + candidate portal, client portal, internal recruitment workspace, admin.
Source of truth: docs/prd.md (requirements, FR-IDs), docs/hld.md, docs/lld-schema.md, docs/lld-api.md.
Always read the relevant doc section before coding. Reference FR-IDs in commit messages.

## Stack

pnpm + Turborepo monorepo. TypeScript strict everywhere.
API + worker: NestJS, Prisma (MySQL 8), BullMQ (Redis), Elasticsearch 8 client.
Web: Next.js (App Router), Tailwind, shadcn/ui, TanStack Query, React Hook Form + Zod.
Shared Zod schemas live in packages/contracts. Never duplicate DTO types.

## Architecture rules (do not break)

- Modular monolith. Module layout: api/ application/ domain/ infra/ (see docs/lld-api.md §12.4).
- No cross-module repository imports. Use the other module's exported service or a domain event.
- Every business table has org_id; every repository query is scoped by the request context orgId.
- Permissions are checked in the API layer with @RequirePermission('module.resource.action'). UI checks are cosmetic only.
- State changes on jobs, applications, submissions go through the state machine in domain/; never update status columns directly.
- Slow work (parsing, AI, email, export, indexing) goes to BullMQ via the outbox; never call AI in a request handler.
- All AI calls go through modules/ai-gateway, log to ai_runs, validate JSON output with Zod.
- Money in paise (BigInt). Dates stored UTC, shown in IST.
- Soft delete via deleted_at; audit log for create/update/delete and sensitive reads.

## Conventions

- Files kebab-case; classes PascalCase; one use case per file (verb-noun.usecase.ts).
- Errors: throw AppError(code, message); codes in UPPER_SNAKE.
- Tests: unit tests for domain + use cases (Jest), e2e for each controller (supertest + test DB).
- Migrations: never edit an applied migration; create a new one.

## Commands

pnpm dev | pnpm test | pnpm lint | pnpm typecheck | pnpm db:migrate | pnpm db:seed
docker compose -f infra/docker-compose.yml up -d (MySQL, Redis, ES, MinIO, Mailpit)

## Workflow

1. Plan first: list files to create/change and the FR-IDs covered. Wait for approval.
2. Implement schema → domain → use cases → controllers → tests → UI.
3. Run lint, typecheck and tests; fix failures before saying done.
4. Summarise what changed and any TODOs.
```

### 14.3 Prompt sequence by phase

Use these as the opening prompt of each session (after plan mode).

1. **Foundation:** "Read docs/hld.md and CLAUDE.md. Scaffold the monorepo (apps/api, apps/worker, apps/web-candidate, apps/web-client, apps/web-internal, packages/contracts, db, ui, config). Add docker-compose with MySQL 8, Redis, Elasticsearch 8, MinIO, Mailpit. Add health endpoints, structured logging with request IDs, env validation, and CI (lint, typecheck, test)."
2. **Auth and IAM:** "Implement modules auth and iam per docs/lld-api.md §12.1 and docs/lld-schema.md (users, roles, permissions, role_permissions, user_roles, refresh_tokens). JWT access + rotating refresh in httpOnly cookies, OTP login for candidates, 2FA TOTP for internal/client users, @RequirePermission guard with scopes, request context with orgId. Seed system roles from PRD §3.3."
3. **Orgs and masters:** "Implement organizations, masters and settings modules (FR-ADM-01, 03, 05) with admin CRUD APIs and an admin UI section in web-internal."
4. **Jobs:** "Implement jobs module: requisition create from client and internal, approval queue, publish, assignments, screening questions, state machine from docs §11 (FR-CLI-03, 05; FR-REC-02, 03, 04). Index jobs to Elasticsearch via outbox events."
5. **Candidates and resumes:** "Implement candidates, files and resumes modules: upload to MinIO/Spaces, virus scan hook, parsing job via ai-gateway with Zod-validated output, dedupe, bulk import (FR-CAN-01–03, FR-REC-07). Index candidates to ES."
6. **Applications and pipeline:** "Implement applications module: apply, tag candidate, configurable pipeline stages, stage machine with reason codes, stage history, kanban API (FR-CAN-06, 07; FR-REC-08, 09)."
7. **AI screening:** "Implement screening module per PRD §6: rubric generation and locking, blind profile builder, scoring job, final score formula with configurable weights, ai_runs logging, override with reason (FR-REC-10)."
8. **QC and submissions:** "Implement qc_reviews, consents, candidate_ownerships and submissions: screener gate, consent request via email/WhatsApp, ownership check, masked resume, client decision API (FR-REC-12, 13; FR-CLI-06, 07; FR-CAN-08)."
9. **Frontends:** one session per portal: candidate job board (SSR + JobPosting schema), client portal (jobs, submissions review), internal workspace (dashboards, search, kanban, screening view).
10. **v1 modules:** interviews, offers/joinings, communications templates, reports, then billing.

### 14.4 Tips that save time

- Ask Claude to write the state machine and its tests first; most bugs in ATS products are illegal status jumps.
- Have Claude generate seed data (5 clients, 50 jobs, 2,000 candidates) early so UI and search feel real.
- After each module, ask for a short ADR in `docs/adr/` if a decision deviated from this doc.
- Review every migration yourself; never let a session drop or rename columns without a plan.

---

## 15. Open questions and decisions

These 14 answers change scope or design; settle them before Phase 1 starts.

### 15.1 Open questions for Kumar

- [ ] Product name and domains ("TalentBridge" is a working title).
- [ ] Revenue model: placement fee %, retainer, per-job, or a mix? Do candidates ever pay?
- [ ] Will client-posted jobs always need our approval, or can trusted clients auto-publish?
- [ ] Should clients see candidate contact details at all, or do we always coordinate interviews?
- [ ] Candidate ownership window per client: 3, 6 or 12 months?
- [ ] Is a separate screener role real in your team today, or does a senior recruiter do QC?
- [ ] Do clients interview directly, or do our recruiters coordinate every round?
- [ ] Is this only for our agency, or do we want to sell it as SaaS to other agencies later (true multi-tenant)?
- [ ] Expected volume in year 1: clients, jobs per month, applicants per job, number of internal recruiters?
- [ ] WhatsApp: do you already have a Business API provider (e.g. Gupshup, Interakt, AiSensy)?
- [ ] Should BD leads live here or in Enterbase?
- [ ] Team size and timeline: how many developers, and is there a fixed launch date?
- [ ] Hosting: DigitalOcean managed MySQL/Redis/OpenSearch-or-self-hosted ES, or another cloud?
- [ ] Mobile apps needed in year 1, or is a responsive PWA enough?

### 15.2 Decisions taken in this draft

| Decision          | Choice                                                                    | Reason                                                                   |
| ----------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Architecture      | Modular monolith + workers                                                | Fast to build, easy to extract services later                            |
| Panels            | 4 apps, role-based views                                                  | Recruiter/screener/lead are roles, not separate products                 |
| Backend           | NestJS + TypeScript + Prisma                                              | Module system and DI fit an expandable platform; team already knows Node |
| Database          | MySQL 8 + Elasticsearch 8 + Redis                                         | Matches existing team expertise and infra                                |
| AI                | Provider-agnostic gateway; small model for parsing, mid model for scoring | Cost control and easy model swaps                                        |
| Tenancy           | `org_id` on every business table                                          | Ready for SaaS without a rewrite                                         |
| Client visibility | Only submitted candidates, contact masked until interview                 | Protects placement fees                                                  |
