# Cobb Strategic Online Academy

A complete, self-contained, **non-Google** professional development platform for Cobb Strategic Leadership & Behavior Services LLC.

- Public Academy website for `academy.cobbllc.net` (proposed subdomain)
- Student portal with enrollment, flexible course progression, the Production Journal, artifacts, assessments, evaluations, and certificates
- Instructor portal with assigned review queue, 1–4 rubric scoring, written feedback, revision requests, and approval
- Administrator portal for courses, users, enrollments, reviews, payments, completions, CPE reporting, support, and audit history
- Flagship offering: **The Production Practice Lab** (7 modules, proposed 6 clock-hours, $49–$99 individual pricing, group pricing)
- Free orientation course: **Academy Orientation: Reflective Practice Foundations** (not a CPE-bearing course)

No Google products are used: no Apps Script, Sheets, Drive, Firebase, Gmail, or Google Fonts.

## Technology

| Layer | Technology |
| --- | --- |
| Server | Node.js 22.5+ (built on Node 24), built-in `node:http` |
| Database | SQLite through built-in `node:sqlite` (`data/academy.db`) |
| File storage | Private folder `data/uploads/` with authenticated downloads |
| Accounts | Built-in secure auth: scrypt password hashing, HttpOnly session cookies, email verification, password reset |
| Payments | Stripe Checkout + signed webhook verification (optional in local mode; see below) |
| Email | Resend API (optional; local mode writes to `data/outbox.log`) |
| Styling | Self-contained CSS and JavaScript; no external fonts or CDNs |

There are **no npm dependencies**. The app runs with `node server.mjs`.

## Quick start

```bash
cp .env.example .env        # optional for local defaults
npm start                   # or: node server.mjs
```

Open <http://localhost:8787>.

On first start the database is created and seeded with:

- The Production Practice Lab (published, pricing tiers)
- The free orientation course (published)
- Demo accounts (when the database is empty):
  - Administrator: `admin@academy.local` / `AcademyAdmin!2026`
  - Instructor: `instructor@academy.local` / `AcademyInstruct!2026`
  - Student: `student@academy.local` / `AcademyStudent!2026`

**Change these credentials before production** by setting `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `INSTRUCTOR_EMAIL`, `INSTRUCTOR_PASSWORD`, `STUDENT_EMAIL`, and `STUDENT_PASSWORD` before the first start. Passwords are stored only as scrypt hashes.

To reset local data: `npm run reset` (deletes the database and uploaded files; the next start reseeds).

## Local test payments

In local development, `DEMO_PAYMENTS` defaults to on when Stripe is not configured. Paid enrollment then records a payment labeled `demo` and activates immediately, with a clear "Local test mode only" notice. This lets you test the full paid-course workflow.

For production, set `NODE_ENV=production` and configure Stripe (or set `DEMO_PAYMENTS=0` to use manual payment verification from the admin portal).

## Stripe setup (paid enrollment)

1. Create a Stripe account and use test keys first.
2. Set `STRIPE_SECRET_KEY` (secret key) and `STRIPE_WEBHOOK_SECRET`.
3. In Stripe, add a webhook endpoint: `https://academy.cobbllc.net/stripe/webhook`.
4. Subscribe to `checkout.session.completed`.
5. Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.

How it works:

- The student selects a pricing tier and submits the enrollment form.
- The server creates a pending enrollment and a Stripe Checkout Session. The browser is redirected to Stripe.
- On return (`/stripe/success`), the server retrieves the session from Stripe and verifies `payment_status === "paid"` and the enrollment ID before activating the enrollment.
- The signed webhook (`/stripe/webhook`) independently verifies the Stripe signature and also activates the enrollment.
- The browser cannot mark an enrollment paid or active. Administrators can also activate a manual/PO payment from **Admin → Enrollments**, which records a verified manual payment.

## Email setup (Resend)

1. Create a Resend account and verify the sending domain (for example `cobbllc.net`).
2. Set `RESEND_API_KEY` and `RESEND_FROM` (for example `Cobb Strategic Online Academy <academy@cobbllc.net>`).

Used for: email verification, password reset, support request alerts, review notifications, and certificate notices.

Without Resend (local mode), emails go to `data/outbox.log`, and verification/reset links are shown on screen **only when `NODE_ENV` is not `production`**. In production without Resend, the site will not display secret links on screen.

## Hosting

This is a standard Node.js app. It can run on any non-Google host that provides Node 22.5+ (for example Render, Railway, Fly.io, or a VPS). Requirements:

- Start command: `node server.mjs`
- Node version: 22.5 or newer (24 recommended)
- A persistent disk mounted at `/app/data` (or set `ACADEMY_DATA_DIR` to a persistent path)
- Environment variables from `.env.example`
- HTTPS at `https://academy.cobbllc.net`, with `BASE_URL=https://academy.cobbllc.net`

A `render.yaml` Blueprint is included for Render. A `Dockerfile` is included for other hosts.

### Deploy on Render with the Blueprint

`render.yaml` at the repository root defines one Render web service:

| Setting | Value |
| --- | --- |
| Name | `cobb-academy` |
| Type and runtime | Web service, Node |
| Plan | `0.5c-512mb` (paid; a persistent disk needs a paid plan) |
| Node version | `24.22.1` (set by `NODE_VERSION`) |
| Build command | `npm install` |
| Start command | `node server.mjs` |
| Health check path | `/` |
| Persistent disk | `academy-data`, 1 GB, mounted at `/app/data` |
| Data folder | `ACADEMY_DATA_DIR=/app/data` |
| Environment | `NODE_ENV=production` |
| Public URL | `BASE_URL=https://academy.cobbllc.net` |
| Local test payments | `DEMO_PAYMENTS=0` (off) |
| Support alert email | `ADMIN_NOTIFY_EMAIL=bransoncobb@cobbllc.net` |
| Email sender | `RESEND_FROM=Cobb Strategic Online Academy <academy@cobbllc.net>` |
| CPE provider number | `CPE_PROVIDER_NUMBER=910105` |

The SQLite database and uploaded files live on the persistent disk at `/app/data`. They survive deploys and restarts. Back up that folder regularly.

#### 1. Create the Blueprint

1. Push this repository to GitHub (branch `main`).
2. Open the [Render Dashboard](https://dashboard.render.com). Select **New**, then **Blueprint**.
3. Connect GitHub and select the `cobb-strategic-online-academy` repository.
4. Render reads `render.yaml` and shows the `cobb-academy` service.
5. Enter values for the dashboard keys in the next section.
6. Approve the plan and create the Blueprint. Render builds and starts the service.

#### 2. Enter the dashboard values

These keys use `sync: false` in `render.yaml`. Render asks for their values during the first Blueprint creation. Secret values are not stored in the repository. You can change any value later on the service's **Environment** page in Render.

| Key | Value to enter |
| --- | --- |
| `ADMIN_EMAIL` | Administrator email address (use a real address). |
| `ADMIN_PASSWORD` | Administrator password (use a strong password). |
| `INSTRUCTOR_EMAIL` | Instructor email address (use a real address). |
| `INSTRUCTOR_PASSWORD` | Instructor password (use a strong password). |
| `STUDENT_EMAIL` | Initial student email address (use a real address). |
| `STUDENT_PASSWORD` | Initial student password (use a strong password). |
| `STRIPE_SECRET_KEY` | Stripe secret key. Use a test key first. |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret. |
| `RESEND_API_KEY` | Resend API key. |

Notes:

- The three accounts are created only when the database is empty, on the first start. Do not reuse the demo passwords from `.env.example`.
- Render prompts for `sync: false` values only during the first Blueprint creation. If you add or change one later, edit it on the **Environment** page. Render does not update those values from the Blueprint.
- Stripe and Resend are optional at first. Online Stripe checkout stays off until you add real Stripe keys. Production email stays off until you add a real Resend key.
- `CPE_PROVIDER_NUMBER` is set to `910105` in `render.yaml`. You can change the provider name or number in the Admin portal under **Completions & CPE**.

After the first deploy, open the `onrender.com` URL shown in Render and check that the Academy home page loads.

#### 3. Add the custom domain `academy.cobbllc.net`

1. In the Render Dashboard, open the `cobb-academy` service.
2. Select **Settings**, then scroll to **Custom Domains**.
3. Select **Add Custom Domain**, enter `academy.cobbllc.net`, and save. Render shows the service's `onrender.com` subdomain (for example `cobb-academy.onrender.com`).
4. Open Cloudflare and select the `cobbllc.net` zone. Go to **DNS**, then **Records**.
5. Add this record:
   - **Type**: `CNAME`
   - **Name**: `academy`
   - **Target**: the `onrender.com` subdomain shown in Render
   - **Proxy status**: **DNS only** (gray cloud)
6. Do not add an `AAAA` record for `academy`. Render uses IPv4 only.
7. Keep the existing Google Workspace MX and TXT records unchanged. Email to `bransoncobb@cobbllc.net` keeps working.
8. Wait a few minutes for DNS to update. In Render, open **Custom Domains** and select **Verify** next to `academy.cobbllc.net`.
9. Wait for Render to issue the TLS certificate. Open `https://academy.cobbllc.net` and check that the site loads.
10. Optional: after Render shows the certificate as valid, you can set the Cloudflare record to **Proxied**. Keep **DNS only** if you do not need Cloudflare in front of Render.

Set Cloudflare **SSL/TLS > Overview** to **Full** (Render's recommendation). `BASE_URL` is already set to `https://academy.cobbllc.net`, so email links and Stripe redirects use the custom domain.

Stripe webhook endpoint: `https://academy.cobbllc.net/stripe/webhook` with the event `checkout.session.completed`.

### Docker and other hosts

A `Dockerfile` is included for hosts that run containers:

```bash
docker build -t cobb-academy .
docker run -p 8787:8787 -v cobb_academy_data:/app/data --env-file .env cobb-academy
```

For other hosts, add a DNS record for `academy` at Cloudflare that points to the host (a CNAME, or an A record if the host gives an IP address). Add the domain in the host's settings. Keep Google Workspace MX/TXT records unchanged so `bransoncobb@cobbllc.net` email keeps working.

## What is implemented

### Public website
- Home, About the Academy, Course Catalog, Course Details, CPE Information, FAQ, Contact and Support, Login, Registration, Forgot/Reset Password, Email Verification
- Certificate verification (`/verify?number=...`) and printable certificate pages (`/certificates/:number`)
- Privacy Policy (`/privacy`), Terms of Use (`/terms`), and Refund and Cancellation Policy (`/refunds`), linked in the footer, on the registration page, and on each course enrollment card

### Student portal
- Registration with email verification, login, logout, password recovery
- Dashboard with course progress, enrollment status, notifications, certificates
- Free and paid enrollment; group/district pricing shown on the course page
- Flexible practicum progression: Module 1 first, Modules 2–6 in any order, Module 7 last (enforced on the server)
- Production Profile with multiple profiles per participant
- Production Journal with the six required sections (context, analysis, application, reflection, future practice, optional evidence note)
- Save draft, submit, versioned submission history, instructor feedback, revise returned entries, resubmit
- Supporting artifact uploads (PDF, images, Word, PowerPoint, Excel, text, CSV, ZIP; 8 MB limit; private downloads)
- Three formal instructor review checkpoints: Production Planning, Production Application, Final Professional Reflection
- Final assessment (auto-graded, retakes allowed) and course evaluation
- Completion requirement validation; automatic certificate issuance only when every requirement is met
- Certificates include provider name, provider number (when set), legal name, course title, version, completion date, clock-hours/CPE status, description, unique certificate number, and verification instructions

### Instructor portal
- Review queue of assigned and unassigned reviews
- Workload counters
- Review page with Production Profile, scoped journal entries, artifacts, rubric scoring (Professional analysis, Application, Reflection, Future practice; 1–4), written feedback, approve or request revision
- Revisions reopen journal entries and create a new review round; all previous rounds are preserved
- Approval of Review 3 triggers completion validation and certificate issuance when all requirements are met
- Feedback turnaround target displayed: five business days

### Administrator portal
- Dashboard stats and recent audit activity
- Users: change role (student/instructor/admin), verify email, send password reset link
- Courses: create courses, edit details, publish/unpublish, retire/restore, toggle CPE approval, manage pricing tiers, add/edit modules (title, duration, HTML content, required activities)
- Enrollments: mark manual/PO payments paid and activate, cancel
- Reviews: view all reviews, assign or reassign instructors, open any review record
- Payments: verified/pending totals and transaction list
- Completions & CPE: provider name/number settings, completion records, historical versions preserved
- Support requests: view and open/close
- Audit log for administrative actions and key student actions

### Security and data integrity
- Server-side role and ownership checks on every protected route (students cannot access other students' work, admin areas, or other instructors' assigned reviews)
- Paid access granted only after server-side Stripe verification, webhook verification, or administrator confirmation
- Completion and CPE eligibility determined only on the server
- Submitted journal entries are locked; revisions create new versions and preserve history
- Unique users, courses, enrollments per user/course, and certificates
- Completion records snapshot course title, version, clock-hours, provider, and CPE approval status at issue, so retiring or editing a course never changes historical records
- Audit log records administrative activity and key workflow events
- Uploaded files are stored outside the public web root and served only to authorized users
- Passwords never stored in plain text; sessions stored as hashes; HttpOnly SameSite cookies; cross-site POST origin check

## CPE status and compliance notes

- **Provider:** Cobb Strategic Leadership & Behavior Services LLC is an approved Texas Education Agency Continuing Professional Education (CPE) provider, provider #910105. Public pages show this status and number. New certificates include the provider name and number.
- `CPE_PROVIDER_NUMBER` defaults to `910105` (also set in `render.yaml` and `.env.example`). The provider name and number can be changed in **Admin → Completions & CPE**. Changes apply to new certificates only; existing certificates keep the values recorded at issue.
- **Course status:** The Production Practice Lab is **proposed** for 6 instructional clock-hours and is marked "CPE approval pending" by default. Public pages and certificates do not claim CPE credit for the course until an administrator marks it CPE-approved (**Admin → Courses → Mark CPE approved**).
- Certificates issued before course approval record completed clock-hours with a note that CPE eligibility was pending at issue.
- Before offering course-level CPE credit, verify course eligibility, clock-hour calculations, and documentation against current Texas CPE rules. Retain provider records for at least seven years.

## Data export and backup

The SQLite database and uploads live in `data/`. Back up that folder together. To move hosts, copy `data/` and set the same environment variables.

## Pricing shown

- Founding pilot cohort: $49 (limited to 15)
- Early-bird: $69
- Standard: $89
- Late: $99
- Returning participant: $69 (not automated as a checkout tier; adjust manually or add a tier)
- Group/district pricing table: 1 = $89, 5 = $375, 10 = $650, 25 = $1,375 (purchase orders handled through contact/admin activation)

## Not yet connected / known limits

- No real Stripe or Resend credentials are included. Connect them in the host environment before accepting live payments and sending production email.
- Domain `academy.cobbllc.net` is not yet pointed to a live host. The Render Blueprint is ready; see Hosting.
- Group enrollment codes, district purchase orders, bulk account creation, and automated district completion reports are shown as pricing/contact flows and manual admin activation, not a bulk-import system.
- Video streaming/hosting for recorded presentations is not built; module content is HTML. You can embed external video URLs in module content if needed.
- CPE provider approval is in place (#910105). Course-level CPE approval for The Production Practice Lab is pending validation by design.
