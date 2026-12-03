# Grand Hotel Chaman test report

Tested on 4 December 2026, India Standard Time. The browser suite uses Chromium, a Next.js production build, synthetic accounts and inventory, and a disposable local MongoDB database. The Vercel smoke tests use public reads only.

## Final results

| Suite | Total | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: | ---: |
| Local Playwright | 31 | 31 | 0 | 0 |
| Read-only production Playwright | 11 | 11 | 0 | 0 |
| Backend recovery suite | 8 | 8 | 0 | 0 |
| **Total** | **50** | **50** | **0** | **0** |

The two corrected recovery browser cases also passed in a separate headed run. That rerun is excluded from the totals to avoid counting the same cases twice. `npm run lint` and `npm run build` passed. Five external checks were blocked and are outside the automated totals: real Gmail, real Twilio, hosted Razorpay UPI, hosted Razorpay Net Banking, and authenticated production testing.

The code builds successfully for Vercel. Production recovery and real online payment readiness depend on configuring and verifying the providers. Changes and reports are in the local workspace.

## Coverage and limitations

- Guest registration, validation, duplicate contacts, sign-in by mobile, incorrect password, session persistence, logout, and separation from the staff portal.
- Guest and admin contact verification, OTP requests and resends, countdown, invalid and expired codes, verification limits, password confirmation, and session revocation. The backend suite covers both email and SMS password reset for both roles. The browser suite exercises a guest email reset and an admin SMS reset.
- Room availability, server-calculated pricing, booking validation, capacity, duplicate request handling, Pay at Counter, receipt download, booking history, and staff cancellation.
- Local Razorpay UPI and Net Banking orders, invalid signatures, failed payments, verified capture, signed webhooks, replay handling, and switching to Pay at Counter after dismissing checkout. The suite replaces Razorpay in the test server and intercepts the checkout script in the relevant browser case.
- Hotel service enquiries and the contact form, including wedding, birthday, conference, and restaurant enquiries. The suite checks MongoDB storage, staff visibility, notifications and recording a response.
- Staff dashboard navigation, room creation, repricing, visibility, removal, and recording a counter payment.
- Public layout at 375 × 812, 412 × 915, 768 × 1024, 1366 × 768, and 1920 × 1080. Browser tests also exercise the checkout and staff dashboard at phone sizes.
- Admin listings have pagination. Search and filtering controls are absent, so those interactions were outside the runnable suite. Firefox, WebKit, maps and WhatsApp handoffs, live payments, real OTP delivery and authenticated production flows were outside the run.

## Bugs and security

The fixes cover missing favicon metadata, sign-out origin changes and undated room availability after past stays. See [BUG_FIX_REPORT.md](BUG_FIX_REPORT.md) for causes and regression checks.

The local suite checks role boundaries, access to another guest's receipt, bcrypt password storage, unique contacts, production-mode secure cookie attributes, and rejection of invalid payment signatures. The existing recovery suite also covers rate limits and removal of obsolete backup codes. Source review checked the session issuer and expiry, session version checks, server validation, receipt escaping, and mutation safeguards. The checked-out staff login uses a password and a role-specific session, with no separate sign-in MFA implementation found.

## Production OTP and deployment environment

The public guest and staff recovery pages show both OTP options disabled. Signed-out visits to `/recovery-phone` redirect to sign-in. Vercel's actual settings could not be inspected from this workspace. Both local environment files lacked the following provider values.

| Feature | Environment variables |
| --- | --- |
| Gmail email OTP | `GMAIL_SMTP_USER`, `GMAIL_SMTP_APP_PASSWORD` |
| Twilio SMS OTP | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_MESSAGING_SERVICE_SID` |
| Razorpay Test Mode in a separate test deployment | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| Runtime prerequisites | `MONGODB_URI`, `JWT_SECRET`. The local production env file lacked `JWT_SECRET`, while the local development env file had it. |
| Optional settings | `OTP_SECRET`, `NEXT_PUBLIC_WHATSAPP_NUMBER` |
| Initial staff seed | `ADMIN_EMAIL`, `ADMIN_PHONE`, `ADMIN_PASSWORD` |
| Local test override | `TEST_MONGODB_URI` for a local replica set only |

Provider acceptance, carrier or mailbox delivery, and the hosted Razorpay checkout remain blocked pending valid credentials, an authorized test inbox and mobile number, and a separate Razorpay Test Mode environment. The repository's [deployment instructions](README.md#deploy-to-vercel) describe server environment configuration.

## Performance observations

One read-only external sample measured about 714 ms for the homepage and 356 ms and 271 ms for the guest and staff password reset pages. Room inventory took 3.14 s in that sample. Three additional room API requests returned 200 in 3.81 s, 643 ms and 628 ms. These are end-to-end times from one client and include network time. The undated availability query now excludes historical stays before grouping booking room IDs.

Chromium exercised about 47% of the JavaScript source characters reported across eight Next.js scripts during one home-to-rooms visit. Code outside the sampled path may be used by other pages or interactions. The largest original site image was the hotel brand JPEG at about 346 KB. Public image decoding and request errors are checked by the browser suite. Sustained load testing was outside this run.

## Reports and files

- Local [Playwright HTML report](.local/playwright/local/html/index.html) and [production HTML report](.local/playwright/production/html/index.html). Open the local report with `npm run test:report`.
- The first headed run recorded the [missing favicon screenshot](.local/playwright/baseline/missing-favicon.png) and its [trace](.local/playwright/baseline/missing-favicon-trace.zip). The public project retains screenshots, video and traces on failure. The authenticated project omits those recordings because it carries synthetic credentials and OTPs. Artifacts are under the Git-ignored `.local/playwright` folder.
- App fixes changed `src/app/layout.js`, `src/app/api/admin/logout/route.js`, `src/app/api/guest/logout/route.js`, and `src/lib/rooms.js`.
- Test files include `playwright.config.js`, the nine `tests/*.spec.js` suites, and the fixtures in `tests/e2e/`. Setup and documentation changes include `next.config.mjs`, `package.json`, `package-lock.json`, `.env.example`, `README.md`, and both reports.

To repeat the public production smoke test from PowerShell:

```powershell
$env:E2E_PRODUCTION_SMOKE = '1'
npm run test:e2e
Remove-Item Env:E2E_PRODUCTION_SMOKE
```
