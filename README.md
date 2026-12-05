# The Grand Hotel Chaman

A Next.js and JavaScript booking site for The Grand Hotel Chaman in Basti, Uttar Pradesh. Visitors can browse rooms and services. Signed-in guests can book rooms, send service enquiries, and view or download booking receipts from `/my-bookings`. Staff manage rooms, bookings, payments and enquiries and can view registered guests from a separate dashboard.

Bookings made before guest accounts were introduced remain available to staff and through their original receipt links. Bookings made while signed in appear in that guest's history.

## Application flow

- The home navigation has separate guest and staff sign-in links. Guests land on the home page unless they started a specific task before signing in. Signing out returns either role to the home page.
- Guests select dates and a guest count, choose up to five available rooms with enough combined capacity, and review one total before choosing a payment method. Pay at Counter confirms the reservation immediately with payment pending. Staff record payment after collecting it at reception.
- Next.js Route Handlers use separate JWT sessions for guest and staff operations. Mongoose stores bookings, payment records and enquiries in MongoDB. Each booking stores its receipt reference and a snapshot of the room and rate. The receipt page and HTML download use the saved data and current payment status.
- Staff can add, edit or delete rooms, manage existing bookings, verify an online order with Razorpay, or record a call response to a service enquiry. Deleting an inventory item requires clearing current and upcoming reservations and preserves previous booking records.

## Guest sign-in

Guests register and sign in with an Indian mobile number and a password. Bookings, payments and enquiries stay associated with the account when the phone changes. Under **My profile → Manage mobile number**, guests can verify their current number or change it using their password and a code sent to the new number. A number change signs out existing guest sessions. Staff sign-in still accepts the staff email or mobile number and password.

## Password recovery

Guests receive password reset codes by SMS on their verified mobile number. Staff can verify an email address or mobile number under **Admin → Account → Password recovery** and use either verified contact. An existing guest SMS verification remains valid when it matches the normalized sign-in number.

Open **Forgot Password?** on the guest or staff sign-in page and request a six-digit code. Codes expire after five minutes and allow five verification attempts. Resends are available after 60 seconds and are rate limited. Resetting signs out existing sessions for that account. New registration and reset passwords need at least 12 characters and at most 72 bytes. Existing passwords continue to work at sign-in.

- For Gmail SMTP, turn on 2-Step Verification for the hotel’s Google account and create an App Password. Set `GMAIL_SMTP_USER` to the full email address and `GMAIL_SMTP_APP_PASSWORD` to the 16-character App Password. The app sends from that mailbox through `smtp.gmail.com` on TLS port 465. These settings replace the previous Resend variables. [Google App Passwords](https://support.google.com/accounts/answer/185833) · [Nodemailer Gmail configuration](https://nodemailer.com/usage/using-gmail/) · [Vercel SMTP support](https://vercel.com/kb/guide/serverless-functions-and-smtp)
- For Twilio SMS, set `TWILIO_ACCOUNT_SID` (starts with `AC`), `TWILIO_AUTH_TOKEN`, and `TWILIO_MESSAGING_SERVICE_SID` (starts with `MG`). In Twilio Console, configure the Messaging Service and its sender pool for delivery to India and enable India in SMS Geographic Permissions. For domestic routing, register the sender and the contact verification and password reset message templates with DLT. The templates use “The Grand Hotel Chaman contact verification code is {OTP}. It expires in 5 minutes.” and “The Grand Hotel Chaman password reset code is {OTP}. It expires in 5 minutes.” Use Twilio’s Messaging Logs to check the actual delivery status. [Messaging Services](https://www.twilio.com/docs/messaging/tutorials/send-messages-with-messaging-services) · [India SMS guidelines](https://www.twilio.com/en-us/guidelines/in/sms)

Set these variables in `.env.local` for local testing or in the deployment environment, then restart or redeploy. For Vercel, use **Settings → Environment Variables**. For Netlify, make them available to **Functions** in the target deploy context. Each provider can be configured independently. Set a separate `OTP_SECRET` of at least 32 random characters if desired. If it is unset, OTP protection uses the existing `JWT_SECRET`.

On Vercel, add the provider variables to **Production** and deploy the updated revision. In Runtime Logs, filter for `[otp]` to see missing or malformed setting names and provider errors. The logs omit contacts, credentials, and OTPs. A public reset request always uses the same acknowledgement for known and unknown contacts. Confirm actual receipt using a guest account and a staff account you control.

For separate maintenance of retired backup-code fields, use the following commands to audit and, with approval, apply that cleanup. Keep the production file out of Git and set an explicit database name in its `MONGODB_URI`.

```powershell
node --env-file=.env.production.local scripts/remove-recovery-codes.mjs
node --env-file=.env.production.local scripts/remove-recovery-codes.mjs --apply
```

The cleanup removes only obsolete recovery-code digests from guests and staff. OTPs and reset sessions issued by earlier versions require a fresh request after deploy.

To test this flow locally, run `npm run build` followed by `npm test`. The suite uses a disposable database on the local MongoDB replica set and simulates email and SMS delivery. Set `TEST_MONGODB_URI` if the replica set runs at a different local address.

## Guest phone migration

The application uses the existing `guests` collection and stores Indian mobile numbers in `+91XXXXXXXXXX` format. The migration preserves guest IDs, email values, passwords, verification data and timestamps. It applies a full unique phone index and a strict collection validator. A partial unique email index preserves uniqueness for existing string email addresses and lets new accounts omit email.

Supply `GUEST_MIGRATION_URI` through your shell or secret manager. Its database must match `--database`. Keep audit output and database snapshots in restricted storage. The default command reports counts and index metadata without writing guest records.

```powershell
node scripts/migrate-guest-phones.mjs --database <database>
```

1. Review the dry run and test the cutover in an isolated copy. If the report lists missing, invalid or duplicate numbers, keep the current guest flow available while the hotel contacts affected guests. Have each guest sign in to the original account or complete the hotel's verified ownership process using a previously verified contact or an in-person identity check tied to the reservation. Verify the guest's chosen mobile number by SMS before approving the update to their existing account. Escalate unresolved duplicates for individual review. A booking reference or claim to a phone number alone is insufficient proof.
2. Before the approved cutover, pause writes to the guest collection across app versions and jobs. Take a restorable database snapshot or guest collection dump, including indexes and validation settings. Verify that the snapshot restores into an isolated database. Run the dry run again while writes are paused.
3. For the explicitly approved remote cutover, apply and verify the constraints with the migration account. The account requires guest read and update access, index and collection metadata permissions, and permission to run `collMod`. Keep the maintenance window open until the new release passes guest registration, migrated-user login, SMS recovery, booking history and admin smoke checks.

```powershell
node scripts/migrate-guest-phones.mjs --database <database> --apply --confirm-db <database> --allow-remote
```

4. Switch guest traffic to the new release before resuming guest writes. Older versions expect 10-digit stored numbers and require guest email at registration. Retire their guest write access at cutover. Keep the application account's ability to list guest collection and index metadata so registration can confirm the constraints are present.

If an apply stops partway through, keep guest writes paused and rerun the audit to diagnose the remaining work. The migration can resume on the same target. To roll back before writes resume, restore the guest collection data and metadata from the pre-cutover backup under the same guest IDs, verify counts and references, then restore the previous app release. If writes have resumed, reconcile post-cutover accounts, bookings and payments against the backup on an isolated copy before any restore. Restoring the snapshot directly would discard those later writes. [MongoDB collection validation](https://www.mongodb.com/docs/manual/reference/command/collmod/) · [MongoDB unique and partial indexes](https://www.mongodb.com/docs/manual/tutorial/unique-indexes-schema-validation/)

## Run locally

1. Install Node.js 22 or later. Use a MongoDB Atlas database or a local MongoDB replica set.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local` and set `MONGODB_URI` and `JWT_SECRET` (at least 32 random characters). Set `ADMIN_EMAIL`, `ADMIN_PHONE` (an Indian mobile number), and `ADMIN_PASSWORD` (12–72 bytes) when creating the first staff account. Generate a local signing secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
4. Set `GUEST_MIGRATION_URI` to the local database URI. On a fresh local database, run `node scripts/migrate-guest-phones.mjs --database grand_hotel_chaman --apply --confirm-db grand_hotel_chaman --create-local`, using the database name in your URI.
5. Run `npm run seed` to create the first staff account and initialize its related collections. For a local demo, use `npm run seed -- --demo-rooms` to add sample AC and Non-AC rooms. Sample inventory accepts Pay at Counter only.
6. Run `npm run dev` and open `http://localhost:3000`. Staff sign in at `/admin/login`. Add the hotel's actual room numbers, rates, capacities and photos in **Rooms** before accepting real reservations.

A replica set is required because reserving a room and updating the payment record use MongoDB transactions. For a fresh local test replica set, run `mongod --replSet hoteldev --port 27028 --bind_ip localhost --dbpath <existing-empty-data-directory>`, then run `mongosh --port 27028 --eval "rs.initiate()"` once. Use `mongodb://localhost:27028/grand_hotel_chaman?replicaSet=hoteldev&directConnection=true` as your local URI.

## Browser tests

Run these commands from the project root with the local MongoDB replica set running.

```powershell
npx playwright install chromium
npm run build
npm run test:e2e
npm run test:e2e:headed
npm run test:report
```

Use `npm run test:e2e:ui` for Playwright UI mode. The suite starts its own server on loopback port 3199, creates and removes a randomly named local database, and uses isolated OTP and Razorpay fixtures. Set `TEST_MONGODB_URI` in the shell if your local replica set uses a different address. See the [test report](TEST_REPORT.md) for the separate, read-only production smoke command.

## Razorpay

- Begin with Razorpay Test Mode. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and a separate `RAZORPAY_WEBHOOK_SECRET`.
- Enable automatic capture and the supported UPI and Net Banking methods in the Razorpay dashboard. Point a webhook at `https://<host>/api/payment/webhook` and subscribe to `payment.captured` and `payment.failed`. Use the same webhook secret as the application.
- Test both methods, failure and retry, and receipt refresh before replacing test credentials with live credentials. Check the account's enabled methods and activation status before taking live payments.
- Online checkout reserves the room for 15 minutes. The server uses the saved room rate, verifies Razorpay signatures and checks the captured amount, currency and method before confirming. A late capture can confirm only while the room is still available for the requested dates. Otherwise the dashboard flags a refund as required.
- Confirmed bookings, outstanding legacy counter requests, and active online holds block overlapping dates. A new stay can begin on another guest's checkout date. Staff can confirm or cancel legacy counter requests and release or cancel confirmed bookings while keeping their history.
- Guests can retry a failed online payment or choose another method in the same checkout. A late capture for a superseded attempt is flagged for refund. For paid cancellations, complete the refund in Razorpay or at reception, then use **Record completed refund** to update the booking.

[Razorpay Web Standard Checkout documentation](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps)

## Deploy to Vercel

Staff sign-in uses the password hash in the `admins` collection of the database selected by the deployment's `MONGODB_URI`. `ADMIN_PASSWORD` is used only to create an account during seeding. Local and production staff passwords can differ. Sign in with the existing production password, then verify staff recovery contacts in **Account** so **Forgot password?** can deliver a code through a configured channel.

Vercel detects Next.js from the project root. Use the default build and output settings. Select Node.js 24.x in the Vercel project settings to match the local runtime used for this project.

1. Run `npx vercel link` from the project root and choose the Vercel project. Deploy from the CLI to upload the current workspace. For automatic deployments from GitHub, connect the repository and push the desired revision.
2. In **Settings → Environment Variables**, set `MONGODB_URI` to a hosted MongoDB replica set connection string that includes the database name. Configure database network access for Vercel and use a user with access to that database. Set a separate `JWT_SECRET` with at least 32 random characters. Add both values to Production and use a separate database and signing secret for Preview if you plan to test there.
3. For this release on an existing database, follow the guest phone migration cutover above. For a new installation only, provision the initial staff account using the seed script and enter the hotel's room inventory in **Admin → Rooms**.
4. Use `npx vercel deploy` for a preview and `npx vercel deploy --prod` for production. Check the public home, staff sign-in, a counter booking and its receipt against the deployed app.
5. To enable online payments, set the three Razorpay variables in [the environment example](.env.example) and point the webhook at `https://<production-host>/api/payment/webhook`. Configure the recovery variables only for the channels you use.

See the [Vercel CLI deployment guide](https://vercel.com/docs/projects/deploy-from-cli) and the [MongoDB Atlas integration guide](https://www.mongodb.com/docs/atlas/reference/partner-integrations/vercel/).

## Deploy to Netlify

1. Import this GitHub repository into Netlify. The root `netlify.toml` sets Node.js 24, `npm run build`, and the `.next` publish directory. Netlify's Next.js adapter handles server-rendered pages and API routes. [Next.js on Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/)
2. In Netlify's environment variables, set `MONGODB_URI` to a MongoDB Atlas replica set URI that includes the production database name. Configure Atlas network access for the deployment and use a database user with access to that database. Set an independent production `JWT_SECRET` with at least 32 random characters. Make both variables available to Functions in the Production deploy context. [Netlify environment variables](https://docs.netlify.com/build/environment-variables/overview/) · [MongoDB Atlas connection setup](https://www.mongodb.com/docs/atlas/driver-connection/)
3. For this release on an existing database, follow the guest phone migration cutover above. For a new installation only, provision the initial staff account using the seed script and enter the hotel's room inventory in **Admin → Rooms**. [Environment variable names](.env.example)
4. For online payments, set the Razorpay variables in Netlify and configure the webhook at `https://<your-netlify-domain>/api/payment/webhook`. Add the optional recovery settings and `NEXT_PUBLIC_WHATSAPP_NUMBER` if you need those features. Make the WhatsApp number available to Builds.

Run `npm run lint` and `npm run build` before deploying. Verify availability for overlapping and back-to-back stays, counter confirmations, online payment status if enabled, receipt access, enquiry submission and responses, staff notifications, and access to the staff area.

The site uses the hotel photographs supplied with the project. Verify the room-type photo assignments, WhatsApp number and inventory before going live.
"# grand-hotel-chaman" 
