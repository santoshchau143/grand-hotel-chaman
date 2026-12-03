"use client";

import Link from "next/link";
import { useState } from "react";
import PasswordField from "./PasswordField";
import { requestJSON, useHydrated } from "@/lib/client";

export default function RecoveryForm({ initialPhone, endpoint = "/api/guest/recovery-phone", backHref = "/my-bookings" }) {
  const ready = useHydrated();
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(false);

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
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  if (completed) return <div className="form-stack">
    <p className="notice success" role="status">Your mobile number is verified for password recovery.</p>
    {backHref && <Link className="button button-dark" href={backHref}>Back to my bookings</Link>}
  </div>;

  return <form className="form-stack" method="post" onSubmit={submit} key={requestId ? "verify" : "request"}>
    {requestId ? <>
      <p className="notice" role="status">Enter the code sent to your mobile number.</p>
      <label>One-time code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
    </> : <>
      <label>Phone number<input name="phone" type="tel" autoComplete="tel" maxLength={22} defaultValue={initialPhone} placeholder="10-digit phone number" required /></label>
      <PasswordField label="Current password" />
    </>}
    {error && <p className="notice error" role="alert">{error}</p>}
    <button className="button button-dark" disabled={!ready || busy}>
      {busy ? "Please wait…" : requestId ? "Verify mobile number" : "Send code"}
    </button>
    {requestId && <button className="text-link form-button" type="button" disabled={busy} onClick={() => { setRequestId(""); setError(""); }}>Request a new code</button>}
  </form>;
}
