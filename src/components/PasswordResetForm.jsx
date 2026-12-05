"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import PasswordField from "./PasswordField";
import { useOtpCountdown } from "./useOtpCountdown";
import { requestJSON, useHydrated } from "@/lib/client";
import { passwordIssue } from "@/lib/password-policy";
import { guestPhoneMaxLength, normalizeGuestPhone } from "@/lib/guest-phone";

const labels = { request: "Send OTP", verify: "Verify OTP", password: "Reset password" };

export default function PasswordResetForm({ channels, loginHref, staff = false }) {
  const router = useRouter();
  const ready = useHydrated();
  const [step, setStep] = useState("request");
  const [channel, setChannel] = useState(channels.email ? "email" : channels.sms ? "sms" : "");
  const [identifier, setIdentifier] = useState("");
  const [requestId, setRequestId] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [seconds, startCountdown] = useOtpCountdown();
  const [expirySeconds, startExpiryCountdown] = useOtpCountdown();
  const codeExpired = step === "verify" && expirySeconds === 0;
  const byPhone = channel === "sms";
  const endpoint = staff ? "/api/admin/password-reset" : "/api/guest/password-reset";
  const settings = staff ? "Staff account" : "My profile";

  useEffect(() => {
    if (step !== "done") return;
    const redirect = window.setTimeout(() => router.replace(loginHref), 2400);
    return () => window.clearTimeout(redirect);
  }, [step, router, loginHref]);

  async function sendCode() {
    const contact = staff ? identifier : normalizeGuestPhone(identifier);
    if (!staff && !contact) {
      setError("Enter a valid Indian mobile number.");
      return;
    }
    const response = await requestJSON(endpoint, { identifier: contact, channel });
    setRequestId(response.requestId);
    setNotice(response.message);
    startCountdown(response.resendAfter);
    startExpiryCountdown(response.expiresIn);
    setStep("verify");
  }

  async function run(action, work) {
    setBusy(action);
    setError("");
    try {
      await work();
    } catch (failure) {
      if (step === "password" && failure.status === 401) setStep("request");
      setError(failure.message);
    } finally {
      setBusy("");
    }
  }

  function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (step === "request") return run("send", sendCode);
    if (step === "verify") return run("verify", async () => {
      await requestJSON(endpoint, { requestId, code: data.code }, "PATCH");
      setStep("password");
    });
    const issue = passwordIssue(data.password) || (data.password !== data.confirmPassword ? "The passwords do not match." : "");
    if (issue) return setError(issue);
    return run("reset", async () => {
      await requestJSON(endpoint, { ...data, requestId }, "PUT");
      setStep("done");
    });
  }

  function editContact() {
    setStep("request");
    setRequestId("");
    setError("");
  }

  if (step === "done") return <div className="form-stack">
    <p className="notice success" role="status">Your password was reset. Returning to sign-in…</p>
    <Link className="button button-dark" href={loginHref}>Continue to sign-in</Link>
  </div>;

  return <form className="form-stack" method="post" onSubmit={submit} key={step + requestId}>
    {step === "request" && <>
      {staff && <fieldset className="choice-list" disabled={Boolean(busy)}>
        <legend>Send a code to</legend>
        <label className="choice">
          <input type="radio" name="delivery" value="email" checked={channel === "email"} disabled={!channels.email}
            onChange={() => { setChannel("email"); setIdentifier(""); setError(""); }} />
          <span>Email address{!channels.email && <small>Currently unavailable</small>}</span>
        </label>
        <label className="choice">
          <input type="radio" name="delivery" value="sms" checked={byPhone} disabled={!channels.sms}
            onChange={() => { setChannel("sms"); setIdentifier(""); setError(""); }} />
          <span>Mobile number{!channels.sms && <small>Currently unavailable</small>}</span>
        </label>
      </fieldset>}
      {channel ? <label>{byPhone ? "Mobile number" : "Email address"}
        <input name="identifier" type={byPhone ? "tel" : "email"} autoComplete={byPhone ? "tel" : "email"}
          placeholder={staff ? undefined : "+91 98765 43210"} autoCapitalize="none" maxLength={staff ? (byPhone ? 22 : 254) : guestPhoneMaxLength} value={identifier}
          onChange={(event) => setIdentifier(event.target.value)} disabled={Boolean(busy)} required />
        <small>Use the contact you verified for recovery under {settings}.</small>
      </label> : <p className="notice">{staff ? "Password recovery" : "SMS password recovery"} is currently unavailable. Contact the hotel for help.</p>}
    </>}
    {step === "verify" && <>
      <p className="notice" role="status">{notice} Enter it within 5 minutes.</p>
      {codeExpired ? <p className="notice" role="status">Your code expired. Request a new code.</p>
        : <p>Code expires in <span role="timer" className="tabular-nums">{Math.floor(expirySeconds / 60)}:{String(expirySeconds % 60).padStart(2, "0")}</span></p>}
      <label>Six-digit OTP<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
        maxLength={6} disabled={Boolean(busy) || codeExpired} required /></label>
    </>}
    {step === "password" && <>
      <p className="notice success" role="status">Code verified. Choose a new password.</p>
      <PasswordField label="New password" autoComplete="new-password" newPassword hint />
      <PasswordField label="Confirm new password" name="confirmPassword" autoComplete="new-password" newPassword />
    </>}
    {error && <p className="notice error" role="alert">{error}</p>}
    <button className="button button-dark" disabled={!ready || Boolean(busy) || !channel || codeExpired}>
      {busy ? "Please wait…" : labels[step]}
    </button>
    {step === "verify" && <div className="actions">
      <button className="button button-outline" type="button" disabled={Boolean(busy) || seconds > 0}
        onClick={() => run("resend", sendCode)}>
        {busy === "resend" ? "Sending…" : seconds > 0 ? "Resend OTP in " + seconds + "s" : "Resend OTP"}
      </button>
      <button className="text-link" type="button" disabled={Boolean(busy)} onClick={editContact}>Change contact</button>
    </div>}
  </form>;
}
