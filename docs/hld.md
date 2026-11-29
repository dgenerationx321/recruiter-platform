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

