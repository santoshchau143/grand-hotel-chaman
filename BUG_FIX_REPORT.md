# Bug fix report

## Missing favicon

Headed Chromium logged a 404 for `/favicon.ico` on public pages. The root layout did not declare an icon, so the browser made its default request. The root layout now exposes the existing hotel artwork as the page icon.

The original failure is captured in the [screenshot](.local/playwright/baseline/missing-favicon.png) and [browser trace](.local/playwright/baseline/missing-favicon-trace.zip). The nine local public-page image and console checks passed after the fix.

## Sign-out could change the origin

The staff sign-out test opened the app at `127.0.0.1` and landed on `localhost` after signing out. Both sign-out handlers built an absolute redirect from the URL reconstructed by Next.js. The handlers now return a relative `Location: /` with HTTP 303 and clear the same role-specific session cookie. Guest and staff browser tests passed for the sign-out destination and subsequent access to a protected page.

## Past stays affected undated room availability

The public availability endpoint searched for blocking bookings across all dates when called without a stay. A completed reservation could therefore hide the room indefinitely. Undated availability now excludes past stays using the hotel's current date in Asia/Kolkata. Date-specific availability retains the existing overlap rules. The regression test passed with an isolated historical reservation and the room still appeared.

## Production OTP availability depends on deployment credentials

Both live password reset pages disable both delivery choices before an OTP request reaches a provider. The application enables Gmail and Twilio separately when each provider's variables are present and pass format checks. The local environment files had neither provider's credentials, and the Vercel dashboard was unavailable for direct inspection.

The local recovery tests use isolated transport fixtures. To enable actual delivery, configure the Gmail and Twilio variables in Vercel and redeploy. See the [environment and provider setup](README.md#password-recovery).

## Automation corrections

The first headed run also exposed issues in the suite itself. The logo locator assumed an image element, guest registration reloaded before the profile navigation settled, and the capacity test expected HTTP 400 where the app returns HTTP 409. The recovered guest's sign-in URL includes a return query parameter. The suite now waits for navigation, checks the sign-in pathname, and scopes error assertions to the form so the Next.js route announcer does not affect them. The isolated payment tests replace the Razorpay SDK's resources in the test child process, resolving the transport fixture timeout seen in the first run. Final verification is recorded in the [test report](TEST_REPORT.md).
