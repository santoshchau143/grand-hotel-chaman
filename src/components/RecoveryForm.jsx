"use client";

import { useState } from "react";
import PasswordField from "./PasswordField";
import { useOtpCountdown } from "./useOtpCountdown";
import { requestJSON, useHydrated } from "@/lib/client";

export default function RecoveryForm({ endpoint, label, destination }) {
  const ready = useHydrated();
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(false);
  const [seconds, startCountdown] = useOtpCountdown();

  async function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      if (requestId) {
        await requestJSON(endpoint, { ...data, requestId }, "PATCH");
        setCompleted(true);
      } else {
        const response = await requestJSON(endpoint, data);
        setRequestId(response.requestId);
        startCountdown(response.resendAfter);
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  if (completed) return <p className="notice success" role="status">Your {label} is verified for password recovery.</p>;

  return <form className="form-stack" method="post" onSubmit={submit} key={requestId ? "verify" : "request"}>
    <p>{destination}</p>
    {requestId ? <>
      <p className="notice" role="status">Enter the six-digit code sent to your {label}. It expires in 5 minutes.</p>
      <label>One-time code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
    </> : <PasswordField label="Current password" />}
    {error && <p className="notice error" role="alert">{error}</p>}
    <button className="button button-dark form-button" disabled={!ready || busy}>
      {busy ? "Please wait…" : requestId ? "Verify " + label : "Send code"}
    </button>
    {requestId && <button className="text-link form-button" type="button" disabled={busy || seconds > 0}
      onClick={() => { setRequestId(""); setError(""); }}>
      {seconds > 0 ? "Request a new code in " + seconds + "s" : "Request a new code"}
    </button>}
  </form>;
}