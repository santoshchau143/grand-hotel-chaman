# Deploy The Grand Hotel Chaman to Netlify

Use an approved, isolated Netlify preview to validate the Linux build, OpenNext runtime, Atlas access, staff notifications and provider integrations before publishing. Keep the existing Vercel site, its DNS and its Razorpay endpoint in service while evaluating the preview. See the [readiness report](NETLIFY_READINESS_REPORT.md) for the results of the local checks.

## GitHub and Netlify settings

1. Review the repository changes and run the local checks below. On approval, push a review branch and open a pull request in the hotel's GitHub repository. Give the Netlify GitHub app access to that repository. [The Grand Hotel Chaman on GitHub](https://github.com/santoshchau143/grand-hotel-chaman)
2. In Netlify, import the GitHub repository after approval. A new import can launch an initial production deploy. For preview-first setup, use a private staging project with isolated test values or configure the project and control publishing before connecting the production branch. Check the team's project and preview visibility and keep preview access restricted to testers. [Git workflows](https://docs.netlify.com/build/git-workflows/overview/) · [Deploy protection](https://docs.netlify.com/deploy/protect-deploys/)
3. Use these settings. The checked-in `netlify.toml` supplies the build command, publish directory, Node major and staff notification mode.

| Setting | Value |
| --- | --- |
| Base directory | Repository root. Leave the UI field blank. |
| Package directory | Repository root. Leave the UI field blank. |
| Build command | `npm run build` |
| Publish directory | `.next` |
| Build Node.js | 24.x via `NODE_VERSION = "24"` |
| Functions Node.js | 24.x via the build runtime default. Verify the resolved runtime in the build log. |
| Framework adapter | Automatically managed Netlify OpenNext adapter |
| Staff notifications | `NEXT_PUBLIC_STAFF_NOTIFICATION_POLLING = "1"` from `netlify.toml`. Next.js inlines this public build setting. |
| Production branch | The repository branch you approve for publishing |

The adapter serves SSR and Route Handlers through Netlify Functions and handles optimized images. Keep the Next.js build output and the automatic adapter. The repository uses no static export, SPA catch-all redirect or manually pinned adapter. [Next.js on Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/) · [Function runtime selection](https://docs.netlify.com/build/functions/configuration/)

## Environment variables

Enter values in the Netlify project environment settings. Use deploy-context specific values and mark credentials as secret. Choose **Functions** for runtime secrets and **Builds** for the public WhatsApp number where the account supports scope selection. On accounts without scope selection, keep values context-specific and keep secrets server-side. Redeploy to apply updates. [Environment variables](https://docs.netlify.com/build/environment-variables/overview/) · [Function environment variables](https://docs.netlify.com/build/functions/environment-variables/)

| Variable | Scope | Production | Deploy Previews and test branch deploys |
| --- | --- | --- | --- |
| `MONGODB_URI` | Functions | Required. Atlas replica set URI with the correct hotel database in the path. | Isolated Atlas database and separate database user. |
| `JWT_SECRET` | Functions | Required. Use at least 32 random characters. | Independent random secret. |
| `OTP_SECRET` | Functions | Optional dedicated secret of at least 32 characters. Falls back to `JWT_SECRET`. | Independent secret if set. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Functions | Required together for online checkout. Use matching live account keys and webhook secret after approval. | Test Mode keys and the test endpoint's webhook secret. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_MESSAGING_SERVICE_SID` | Functions | Required together for guest SMS verification and recovery and staff SMS recovery. | Isolated approved messaging setup and approved tester numbers. |
| `GMAIL_SMTP_USER`, `GMAIL_SMTP_APP_PASSWORD` | Functions | Required together for staff email verification and recovery. | Dedicated test mailbox and approved recipients. |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | Builds | Optional. Use the international number with digits only. The default uses the hotel contact number. | Use an approved public number or leave unset for the default. |
| `NEXT_PUBLIC_STAFF_NOTIFICATION_POLLING` | Builds | Public transport setting already set to `1` in `netlify.toml`. | Same repository setting. |
| `ADMIN_EMAIL`, `ADMIN_PHONE`, `ADMIN_PASSWORD` | Provisioning shell only | Read by the seed script when provisioning a new database. Existing staff authenticate from MongoDB. | Use isolated staff fixtures. |
| `TEST_MONGODB_URI` | Local test shell only | Unset. | Local test override for a loopback replica set. |
| `GUEST_MIGRATION_URI` | Authorized migration shell only | Explicit URI for a separately approved audit or migration. | Use an isolated restore for rehearsals. |

Keep `.env.local` on the development machine and transfer only the individual values appropriate to each deployment context. The production build needs no database or provider credentials. Use the Functions scope for secrets consumed by SSR and Route Handlers. Never put secrets in `NEXT_PUBLIC_*` or commit them to Git.

## MongoDB Atlas and guest migration

1. Select a transaction-capable Atlas cluster and use the hotel database name explicitly in the URI. Bookings and payment settlement use transactions. Use a separate authentication identity for each environment with read/write on its application database, access to list the guest collection and indexes, and access to required collection/index initialization. The Vercel deployment's streaming notifications also need change-stream access. Keep elevated migration permissions in a separate account. [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/) · [Connect to Atlas](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/)
2. Configure an approved network path. Netlify's default function egress IPs can change. If using Netlify Private Connectivity, allowlist all documented static IPs for the actual function region and confirm plan availability. Keep existing Vercel access during validation and use a distinct Atlas identity for Netlify so its access can be revoked independently. If the plan cannot provide egress compatible with your Atlas policy, settle the network design before launch. [Netlify Private Connectivity](https://docs.netlify.com/manage/security/private-connectivity/) · [Atlas IP access lists](https://www.mongodb.com/docs/atlas/security/ip-access-list/)
3. Test the database from a deployed preview using room availability and disposable guest and booking flows. Monitor connections during concurrent requests and cold starts. Mongoose reuses one connection promise per warm process, retries failed initial connections and uses a five-second server-selection timeout. If the Atlas connection budget calls for a smaller pool, test a lower `maxPoolSize` in the URI under concurrent booking and notification traffic.
4. Check the existing `guests` collection. Registration requires a full, non-sparse unique phone index, strict database validation for the required `+91XXXXXXXXXX` string, and no full unique index on optional legacy email. Obtain approval to run the dry run on the target database or run it on an isolated restore. Set `GUEST_MIGRATION_URI` securely and use the same explicit database name in the URI and command.

```text
node scripts/migrate-guest-phones.mjs --database <database>
```

### Separate migration approval checklist

- Confirm the source database, target database and application versions that share guest writes. Check counts, normalized values, index metadata and validation settings. Preserve guest ObjectIds, passwords, optional emails and all booking, payment and enquiry links.
- Resolve missing, invalid or duplicated numbers using the hotel's verified account ownership process before an apply. Run a rehearsal against a restore.
- If production needs a migration, take and verify a backup, pause guest writes across all hosts, rerun the dry run and obtain explicit approval. Use temporary index and `collMod` permissions for the approved window. Follow the repository's [guest phone migration and rollback procedure](README.md#guest-phone-migration). The script's remote apply requires both `--apply --confirm-db <database>` and `--allow-remote`.
- Repeat verification after the migration. Confirm legacy users can sign in, guests can register without an email and booking history still resolves. Keep the backup and reconcile any later writes before considering a database restore.

For a disposable database, create the `guests` collection and apply the guest constraints using the same approved migration workflow, then provision isolated staff accounts and AC and Non-AC room inventory. The seed script is for initial provisioning and local fixtures.

## Razorpay, Twilio and Gmail

- In Razorpay Test Mode, enable UPI and NetBanking as supported by the test account and use automatic capture. Register `https://<approved-test-host>/api/payment/webhook` with `payment.captured` and `payment.failed` and set the same secret in the preview Functions context. A restricted preview may block Razorpay's request before it reaches your app. If needed, use a separately approved, isolated test host reachable by Razorpay. Verify success, failure, retry, duplicate delivery, amount and status, receipt and history. Before production, register `https://<your-netlify-domain>/api/payment/webhook` using the live account only after approval. Coordinate the old and new endpoints with outstanding orders so captures are processed during migration. The route verifies the HMAC over the original request bytes. [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test) · [Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps)
- For Twilio, verify that the Messaging Service has a sender that can reach Indian mobiles and that India is enabled where applicable. Check the account's trial recipient and message-body restrictions. If using the domestic gateway, verify DLT registration and exact template matching with Twilio. This app currently sends a message body with its Messaging Service SID, so confirm that the chosen route works with those parameters before launch. After approval, exercise guest verification and recovery from the preview and confirm carrier delivery in the Twilio logs. An accepted API response alone confirms submission. [Twilio India SMS guidelines](https://www.twilio.com/en-us/guidelines/in/sms) · [Twilio trial limitations](https://www.twilio.com/docs/usage/trials)
- For Gmail, provision an approved mailbox with a Google App Password and verify staff email recovery from the deployed function. The app uses implicit TLS at `smtp.gmail.com:465` with five-second connection and greeting timeouts and an eight-second socket timeout. Inspect the sanitized function error code and Gmail account state for failures. If the preview shows persistent egress or account restrictions, consider an HTTPS email provider such as Postmark only after approval for an admin email change. [Gmail SMTP settings](https://developers.google.com/workspace/gmail/imap/imap-smtp) · [Google App Passwords](https://support.google.com/accounts/answer/185833) · [Postmark Email API](https://postmarkapp.com/developer/api/email-api)

## Local and preview verification

Use Node.js 24.x, a disposable local replica set, and the existing OTP and Razorpay fixtures. The two automated suites start the built application and create their own test databases. On PowerShell, use `npm.cmd` if script execution is restricted.

```text
npm ci
npm run lint
npm run build
npm test
npm run test:e2e
```

With an available Netlify CLI, use `netlify build --offline --context deploy-preview` for a local attempt in an isolated checkout. If the Windows Turbopack build reaches packaging and fails on a symlink, changing the build command to `npm run build -- --webpack` in that temporary checkout can check the rest of the adapter packaging. Keep the repository build command for the managed Linux preview and verify deployed Functions there. [Netlify CLI](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/)

To test the Netlify notification mode locally, set `NEXT_PUBLIC_STAFF_NOTIFICATION_POLLING=1` in the shell before building and keep it set when running Playwright. In PowerShell, use `$env:NEXT_PUBLIC_STAFF_NOTIFICATION_POLLING = '1'`. An ordinary build with the setting unset uses the Vercel EventSource behavior.

In the approved preview, inspect **Deploys** for dependency installation, Node selection, the detected Next.js adapter and route/function packaging. Check the runtime logs in **Logs & metrics** for transaction, timeout and provider errors. Use separate browser sessions for guests and staff.

- Check the homepage, room catalogue, contact details, service catalogue, images at phone and desktop widths, and the browser console.
- Check registration without email, invalid and duplicate mobile input, sign-in and logout, HTTPS cookie flags, profile and history access, SMS verification and recovery. Check guest and staff pages from a fresh browser context for cross-user response caching.
- Check booked and overlapping dates, back-to-back stays, prices, guest capacity, counter booking, UPI, NetBanking, payment failure and retry, replayed webhooks, receipt downloads and booking history.
- Check Restaurant contact, all five event enquiry flows, the selected service after sign-in, WhatsApp actions and staff enquiry responses.
- Check staff email and configured phone sign-in, OTP recovery on both channels, dashboard, rooms, bookings, payments, enquiries and logout. With the dashboard open, create a test notification and confirm it appears after the next 15-second refresh. Mark it as read and confirm immediate removal. Switch away from the tab and back to verify the refresh behavior. The Netlify build uses short requests because its 60-second function limit is shorter than the original 270-second stream. [Netlify Functions limits](https://docs.netlify.com/build/functions/configuration/)

## Production release and rollback

1. Confirm all preview checks passed, review the approval status for any guest migration, and obtain explicit approval to publish.
2. Set scoped Production values, confirm the target Atlas network path and database constraints, and establish the live webhook plan. Publish the approved deploy from the production Git branch or select the approved deploy in Netlify according to your project's publish settings. Verify TLS and the final domain. Existing guest and staff cookies are host-only, so users sign in again on the new hostname.
3. Confirm the public catalogue, availability, protected redirects and asset loading. Review Functions logs and provider dashboards. Keep Vercel operational until the new site has passed the agreed checks. If adding a custom domain, record the previous DNS settings and complete the switch only after sign-off.
4. For an application rollback, go to **Deploys**, select the last known good published deploy and publish that deploy. Lock auto-publishing if necessary so the next build cannot overwrite the rollback. Review webhook targets and in-flight payments before switching traffic. A deploy rollback does not revert database schema or records. Follow the separate migration rollback procedure for a database rollback. [Manage deploys and rollbacks](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/)

## Troubleshooting and limits

| Symptom | Check |
| --- | --- |
| Dependency or compile failure | Confirm Node 24.x, the committed lockfile, correct filename casing and Linux-native optional dependencies. Review the managed build log before clearing the build cache. If Windows reports `EPERM` creating a Mongoose symlink in OpenNext packaging, rerun the standard build in the managed Linux preview. |
| Pages work but routes 404 | Confirm automatic OpenNext detection and the root `.next` setting. Check adapter output for the generated function and route mapping. |
| Rooms are empty or MongoDB times out | Verify the Functions-scoped URI, DNS, explicit database name, Atlas runtime allowlist and actual room inventory. |
| Guest registration returns 503 | Check the guest index and strict validator with a migration dry run. Validate the app user's metadata permissions. |
| Sessions redirect to login | Check HTTPS and the Functions-scoped signing secret for the actual deploy context. Use the same hostname for login and authenticated requests. |
| Webhook returns 403 | Confirm the webhook secret for that endpoint and mode, and verify the body arrives unmodified. Recheck any preview protection when Razorpay cannot reach the endpoint. |
| OTP fails | Check sanitized provider status codes. For SMS, verify the Messaging Service, geo permissions, destination and carrier logs. For email, investigate the SMTP timeout or authentication error. Use approved recipients for delivery checks. |
| Notifications reconnect repeatedly | Confirm the build received `NEXT_PUBLIC_STAFF_NOTIFICATION_POLLING=1` and check the dashboard requests. A Netlify dashboard should fetch the JSON snapshot every 15 seconds while visible. |

Netlify's Credit-based Free plan has a hard limit of 300 monthly credits and one concurrent build per team. The published rates are 15 credits per production deploy, 10 per GB-hour of compute, 20 per GB of bandwidth and 2 per 10,000 web requests. Build minutes have no separate meter on these plans. Preview deploys have no deploy fee, while their traffic and compute count. One visible staff dashboard can make around 240 notification requests per hour, plus requests after staff actions or tab switches. Short requests may suit a low-traffic hotel, but check real usage with staff workflows, Image CDN traffic and production deploy frequency. Legacy plans use their own terms. [Netlify credit rates](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/) · [Netlify plan limits](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/)

Functions default to 1,024 MB and 60 seconds, with a 6 MB buffered payload and 20 MB streamed response limit. This app uses small JSON bodies, provider webhooks and generated HTML receipts. Check the actual OpenNext function artifact size, deployment acceptance, cold starts and memory in the managed preview. Atlas, restricted egress, SMS, email service and payment processing can carry separate costs. [Netlify Functions configuration](https://docs.netlify.com/build/functions/configuration/)
