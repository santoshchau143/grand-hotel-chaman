"use client";

import Link from "next/link";
import { useState } from "react";
import PasswordField from "./PasswordField";
import { requestJSON, useHydrated } from "@/lib/client";

const methods = { request: "POST", verify: "PATCH", password: "PUT" };
const labels = { request: "Send OTP", verify: "Verify OTP", password: "Reset password" };

export default function PasswordResetForm({ channels, loginHref, staff = false }) {
  const ready = useHydrated();
  const [step, setStep] = useState("request");
  const [channel, setChannel] = useState(channels.sms ? "sms" : channels.email ? "email" : "backup");
  const [identifier, setIdentifier] = useState("");
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const byPhone = channel === "sms";
  const byBackup = channel === "backup";
  const endpoint = staff ? "/api/admin/password-reset" : "/api/guest/password-reset";
  const settings = staff ? "Staff account" : "My profile";
  const passwordLimits = staff ? { minLength: 12, maxLength: 72 } : {};

  async function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      if (byBackup) {
        await requestJSON(endpoint, { ...data, channel }, "PUT");
        setStep("done");
        return;
      }
      const payload = step === "request" ? { identifier: data.identifier, channel } : { ...data, requestId };
      const response = await requestJSON(endpoint, payload, methods[step]);
      if (step === "request") {
        setRequestId(response.requestId);
        setStep("verify");
      } else {
        setStep(step === "verify" ? "password" : "done");
      }
    } catch (failure) {
      if (step === "password" && failure.status === 401) startOver();
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    setStep("request");
    setRequestId("");
    setError("");
  }

  function changeChannel(event) {
    setChannel(event.target.value);
    setIdentifier("");
    setError("");
  }

  if (step === "done") return <div className="form-stack">
    <p className="notice success" role="status">Your password was reset. Sign in with your new password.</p>
    <Link className="button button-dark" href={loginHref}>Sign in</Link>
  </div>;

  return <form className="form-stack" method="post" onSubmit={submit} key={step}>
    {step === "request" && <>
      <fieldset className="choice-list" disabled={busy}>
        <legend>Recovery method</legend>
        <label className="choice">
          <input type="radio" name="delivery" value="email" checked={channel === "email"} onChange={changeChannel} disabled={!channels.email} />
          <span>Email code{!channels.email && <small>Currently unavailable</small>}</span>
        </label>
        <label className="choice">
          <input type="radio" name="delivery" value="sms" checked={byPhone} onChange={changeChannel} disabled={!channels.sms} />
          <span>SMS code to your phone{!channels.sms && <small>Currently unavailable</small>}</span>
        </label>
        <label className="choice"><input type="radio" name="delivery" value="backup" checked={byBackup} onChange={changeChannel} /> Backup code</label>
      </fieldset>
      <label>{byPhone ? "Verified phone number" : "Account email"}
        <input name="identifier" type={byPhone ? "tel" : "email"} autoComplete={byPhone ? "tel" : "email"}
          autoCapitalize="none" maxLength={byPhone ? 22 : 254} value={identifier}
          onChange={(event) => setIdentifier(event.target.value)} disabled={busy} required />
        {byPhone && <small>Use the phone number you verified for SMS recovery under {settings}.</small>}
      </label>
      {byBackup && <label>Backup code
        <input name="backupCode" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={64} disabled={busy} required />
        <small>Use a code you saved from {settings}.</small>
      </label>}
    </>}
    {step === "verify" && <>
      <p className="notice" role="status">{byPhone
        ? "If this phone number is verified for SMS recovery, you’ll receive a six-digit code by SMS."
        : `If this email address is linked to a ${staff ? "staff" : "guest"} account, you’ll receive a six-digit code by email.`} Enter it within 10 minutes.</p>
      <label>One-time code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
    </>}
    {(step === "password" || byBackup) && <>
      {!byBackup && <p className="notice success" role="status">Code verified. Choose a new password.</p>}
      <PasswordField label="New password" autoComplete="new-password" newPassword {...passwordLimits}
        hint={staff ? "Use at least 12 characters and at most 72 bytes, with no spaces at either end." : true} />
      <PasswordField label="Confirm new password" name="confirmPassword" autoComplete="new-password" newPassword {...passwordLimits} />
    </>}
    {error && <p className="notice error" role="alert">{error}</p>}
    <button className="button button-dark" disabled={!ready || busy}>{busy ? "Please wait…" : labels[byBackup ? "password" : step]}</button>
    {step === "verify" && <button className="text-link form-button" type="button" disabled={busy} onClick={startOver}>Start over</button>}
  </form>;
}
