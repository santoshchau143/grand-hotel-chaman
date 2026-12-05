# The Grand Hotel Chaman Netlify readiness report

**READY AFTER CONFIGURATION.** The repository uses a supported Next.js architecture and builds without database or provider credentials. With approval, the Netlify build now uses short authenticated requests for staff notifications. Default Turbopack packaging failed on a Windows symlink. OpenNext packaged the app successfully with Webpack in a temporary checkout. Production sign-off depends on a successful managed Linux preview, Atlas runtime access and provider verification. See the [deployment guide](NETLIFY_DEPLOYMENT.md) for the release procedure.

## Versions and configuration

The verification machine ran Windows with Node.js **24.14.1**, npm **11.11.0**, Next.js **16.5.0**, React and React DOM **19.3.1**, Mongoose **9.13.2**, MongoDB driver **7.9.1**, bcryptjs **3.0.3**, jose **6.2.19**, Razorpay SDK **2.9.8**, Nodemailer **10.6.3**, Sharp **0.35.6**, Tailwind CSS **4.3.5**, Playwright **1.65.2**, ESLint **9.39.5**, and local MongoDB Server **8.2.7**. The app permits Node.js 22 or later. Netlify uses **Node.js 24.x**, repository root as its base, **`npm run build`**, **`.next`** as its publish directory and the automatically managed OpenNext adapter. [Netlify Next.js support](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/)

## Compatibility

The classifications describe repository and configuration readiness. See the test matrix for execution results.

| Feature | Classification | Reason |
| --- | --- | --- |
| Next.js, React, App Router, dynamic routes, SSR and Server Components | COMPATIBLE | Next.js 16.5.0 is within Netlify's documented OpenNext support. The production build contains request-rendered pages and routes. |
| Node.js, npm and lockfile | COMPATIBLE | Node 24 satisfies the project and local CLI requirements. `npm ci` succeeded and the lockfile includes the Linux native optional packages for Next.js, CSS processing and image optimization. |
| Pages Router, middleware or Proxy, Server Actions | COMPATIBLE | The project uses App Router pages and Route Handlers. These other Next.js features have no entry points in this repository. |
| API routes and Route Handlers | COMPATIBLE | All 23 handlers compile for the Node runtime with standard Web Request and Response interfaces. The deployed adapter route map still needs a preview check. |
| Image optimization and assets | COMPATIBLE | Local photos and logo resolve using exact casing. The adapter supports `next/image` through Image CDN. |
| MongoDB Atlas and Mongoose | REQUIRES CONFIGURATION | Set scoped Atlas credentials, explicit database and network access for the runtime. Booking and payment writes require a replica set and transactions. |
| JWT and cookies | REQUIRES CONFIGURATION | A server-only signing secret of at least 32 characters is required. Signed-in pages read request cookies. Production cookies are Secure, HTTP-only, Strict and host-only. |
| Guest registration and mobile login | REQUIRES CONFIGURATION | Local guest flows use password plus normalized mobile and permit registration without email. Registration and phone changes require live guest index and schema metadata. |
| Guest SMS verification and recovery | REQUIRES CONFIGURATION | Twilio values, a sender that supports Indian mobile delivery and a deployed delivery test are required. OTP limits and counters are persisted to MongoDB. |
| Staff email/phone authentication, dashboard and management | REQUIRES CONFIGURATION | Staff credentials are read from the existing MongoDB records. Staff OTP is available through the configured recovery paths. |
| Staff notifications | COMPATIBLE | Required a code fix because the 270-second stream exceeded the 60-second Functions limit. Netlify now refreshes every 15 seconds while the dashboard is visible and refreshes after mark-as-read. The Vercel build uses EventSource. |
| Gmail SMTP | REQUIRES CONFIGURATION | Staff email verification and recovery need a Gmail App Password and deployed TLS connectivity to port 465. |
| Twilio Programmable Messaging | REQUIRES CONFIGURATION | Check service credentials, India routing, trial restrictions and applicable approved templates. Mocks cannot establish carrier delivery. |
| Razorpay order, UPI, NetBanking and checkout | REQUIRES CONFIGURATION | Three server runtime variables enable checkout. Netlify needs working Test Mode credentials before Live Mode is considered. |
| Razorpay webhook | REQUIRES CONFIGURATION | Configure `https://<your-netlify-domain>/api/payment/webhook` with a matching secret and event subscriptions. The handler verifies the original bytes before JSON parsing. |
| Availability, counter booking, receipts, history and service enquiries | COMPATIBLE | Local transactional flows use the existing data models and relative APIs. Receipts are generated in memory and use authorization and private cache headers. |

## Database and providers

- `.env.local` points to a local replica set. `.env.production.local` contains a replica-set URI naming three Atlas hosts and an explicit database. All three hosts resolved and passed certificate-verified TLS from the workstation. This check used no authentication and sent no database commands. The production database name and connection string are excluded from this report.
- The application caches its Mongoose connection promise per process and clears the cached promise after a failed initial connect. Transactions use MongoDB sessions. The local suites exercise database-backed operations. Atlas authentication from Netlify, cold-start concurrency and connection-pool utilization require deployed measurements.
- The existing collection is `guests`, keyed by ObjectId. The disposable migration tests verify dry-run behavior, full unique phone indexing, strict database validation, optional legacy email preservation and relationships. The validator enforces a required `+91XXXXXXXXXX` string. Production guest index and validator status require an authorized audit. See the guide for the separate migration approval and rollback steps.
- In `.env.local`, the missing names are `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_MESSAGING_SERVICE_SID`. `ADMIN_PHONE`, `OTP_SECRET`, `NEXT_PUBLIC_WHATSAPP_NUMBER` and `TEST_MONGODB_URI` are also unset there. Those four are optional or local-only. The Gmail settings are present locally. `.env.production.local` supplies an Atlas URI and staff seed variables. Netlify still needs its own Functions-scoped signing and provider values.

## Runtime and security review

- Guest and staff sessions use separate JWT issuers and cookie names, HS256, eight-hour expiration and stored session versions. The app uses bcrypt password hashes, type and identifier checks for database queries, account-level login rate limits, and MongoDB-backed OTP cooldowns, attempt counts and one-time grants. JSON mutations use same-site request checks. Razorpay uses timing-safe signature comparison and state-guarded transactional settlement.
- Payment creation uses an expiring database claim and stores the payment order before reuse. Settlement and duplicate webhook handling are backed by MongoDB. A provider/network failure immediately after external order creation still warrants a Test Mode recovery check.
- Signed-in routes render from request cookies. Successful sensitive API paths, staff notification snapshots and receipts use no-store or private caching controls. Confirm the deployed adapter's cache headers with two independent signed-in sessions.
- The case audit checked 310 local imports and 12 literal image references. The app uses relative internal APIs and verified external provider URLs. No Vercel-specific application URL, Vercel environment variable, wildcard CORS rule, cookie domain override, static export or local receipt-storage dependency was found. Global canonical URL, Open Graph metadata, a sitemap and a robots file are absent. Staff pages declare no-index metadata. The only tracked environment file is `.env.example`. npm's advisory registry returned zero known advisories and npm reported an ESLint 9 support deprecation.

## API review

| Route group | Methods and purpose |
| --- | --- |
| `/api/guest` | Register, sign in and sign out via POST. Phone and recovery verification via POST/PATCH. Password reset via POST/PATCH/PUT. |
| `/api/admin` | Sign-in and logout via POST, sign-in phone via PATCH, recovery contacts via POST/PATCH, password reset via POST/PATCH/PUT, enquiry updates via PATCH and notifications via GET/PATCH. |
| `/api/rooms` | Public availability via GET, staff inventory creation via POST and staff updates/removal via PATCH/DELETE. |
| `/api/bookings` | Booking creation via POST, staff actions via PATCH and HTML receipt retrieval via GET. |
| `/api/payment` | Server-priced order creation, client signature verification and raw Razorpay webhook intake via POST. |
| `/api/enquiries` | Authenticated guest submission via POST. |

## Changes and admin scope

| File | Change |
| --- | --- |
| `netlify.toml` | Enables the public build-time staff notification setting on Netlify. The existing OpenNext detection and Node 24 settings apply. |
| `src/app/api/admin/notifications/route.js` | Uses the authenticated JSON snapshot and ends stream requests with HTTP 204 in Netlify builds. |
| `src/components/AdminNotifications.jsx` | Polls while visible and refreshes after staff mark a notification as read on Netlify. |
| `tests/enquiry.spec.js` | Adds regression coverage for transport, access control, fresh notifications and mark-as-read. |
| `README.md` | Links to the deployment guide. |
| `NETLIFY_DEPLOYMENT.md` | Manual preview, configuration, production release and rollback instructions. |
| `NETLIFY_READINESS_REPORT.md` | Compatibility and test evidence. |

Admin source changes were limited to the two approved notification files. Deleted files, commits, pushes and deployments during this audit all total zero.

## Testing

| Check | Result |
| --- | --- |
| Locked installation, npm registry audit, casing and asset paths | PASS |
| ESLint | PASS |
| Windows Next.js production build | PASS |
| Netlify local build with its default Turbopack and OpenNext | FAIL at adapter packaging. CLI 27.22.1 selected OpenNext 5.16.10 automatically, applied the project build settings and compiled Next.js. Windows returned `EPERM` when the adapter tried to create a Mongoose symlink in the generated function. |
| Netlify local OpenNext packaging with a temporary Webpack build | PASS. The generated SSR and API function archive was 17.60 MiB compressed and 49.79 MiB unpacked. The repository still uses the standard `npm run build` command. |
| Offline Netlify Dev proxy | FAIL. The underlying Next.js server reached readiness. HTTP through the local Netlify proxy timed out during Edge Functions setup. |
| Direct `npm run start` smoke in the isolated checkout | PASS, seven HTTP checks covering the homepage, rooms API, staff redirect and API protection, original and optimized images, and contact page with its WhatsApp link. |
| `npm test`, including validation, migration, OTP limits and recovery | PASS, 11 tests on a disposable replica set with mocked Gmail and Twilio delivery |
| Baseline browser regression | PASS, 38 tests before the notification change |
| Netlify notification-mode browser suite | PASS, 39 tests on the production Next.js build with `NEXT_PUBLIC_STAFF_NOTIFICATION_POLLING=1`. Includes signed-out protection, snapshot cache control, rejection of long streams, an update on the next poll and immediate mark-as-read. |
| Vercel-style notification regression | PASS, one targeted browser test on a fresh production build with the polling setting unset. EventSource delivered new notifications and reflected mark-as-read. |
| Public navigation, room and service cards, image loading, console and responsive layout | PASS, local Playwright |
| Guest phone registration, validation, duplicate rejection, sessions, logout, phone change and password recovery | PASS, local Playwright and `npm test` |
| Room availability, pricing, capacity, Pay at Counter, receipts and history | PASS, local Playwright with a disposable replica set |
| Test-fixture Razorpay checkout, UPI and NetBanking, webhook signature and duplicate settlement | PASS, local Playwright with mocked Razorpay |
| Service selection, all six enquiries, persistence and staff response | PASS, local Playwright |
| Staff email and phone authentication, OTP recovery, dashboard, inventory, bookings, payments, enquiries and logout | PASS, local suites using synthetic staff and mocked delivery |
| Existing Vercel site, read-only smoke | PASS, 14 browser tests |
| MongoDB DNS and TLS to configured Atlas members | PASS from the workstation |
| Production Atlas authentication, guest index/validator, migration dry run and deployed cold starts | NOT RUN |
| Netlify Linux managed build and deployed function bundle, time and memory | NOT RUN |
| Netlify Deploy Preview and production deployment | NOT RUN |
| Actual Razorpay Test Mode calls, checkout methods and provider-delivered webhooks | NOT RUN |
| Actual Twilio messages and Gmail OTPs from Netlify Functions | NOT RUN |

Finish the approved staging workflow in the [deployment guide](NETLIFY_DEPLOYMENT.md). The launch checklist covers GitHub and Netlify, Atlas network and migration approval, Razorpay Test Mode and webhook setup, Twilio messaging configuration and Gmail recovery.
