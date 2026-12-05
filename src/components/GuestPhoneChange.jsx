"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { guestPhoneMaxLength, normalizeGuestPhone } from "@/lib/guest-phone";
import { requestJSON, useHydrated } from "@/lib/client";
import PasswordField from "./PasswordField";
import { useOtpCountdown } from "./useOtpCountdown";

export default function GuestPhoneChange() {
  const router = useRouter();
  const ready = useHydrated();
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [seconds, startCountdown] = useOtpCountdown();

  async function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    setBusy(true);
    try {
      if (requestId) {
        await requestJSON("/api/guest/sign-in-phone", { requestId, code: data.code }, "PATCH");
        router.replace("/login?next=%2Frecovery-phone&phoneChanged=1");
        router.refresh();
        return;
      }
      const phone = normalizeGuestPhone(data.phone);
      if (!phone) throw new Error("Enter a valid Indian mobile number.");
      const { requestId: id, resendAfter } = await requestJSON("/api/guest/sign-in-phone", { ...data, phone });
      setRequestId(id);
      startCountdown(resendAfter);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <form className="form-stack" method="post" onSubmit={submit} key={requestId}>
    {requestId ? <>
      <p className="notice" role="status">Enter the six-digit code sent to your new mobile number. The code expires in 5 minutes.</p>
      <label>Six-digit OTP<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
    </> : <>
      <label>New mobile number <small>(India, +91)</small>
        <input name="phone" type="tel" autoComplete="tel" placeholder="+91 98765 43210" maxLength={guestPhoneMaxLength} required />
      </label>
      <PasswordField label="Current password" />
    </>}
    {error && <p className="notice error" role="alert">{error}</p>}
    <button className="button button-dark form-button" disabled={!ready || busy || (!requestId && seconds > 0)}>
      {busy ? "Please wait…" : requestId ? "Verify and change number" : "Send OTP"}
    </button>
    {requestId && <button type="button" className="text-link form-button" disabled={busy || seconds > 0}
      onClick={() => { setRequestId(""); setError(""); }}>
      {seconds > 0 ? "Request another code in " + seconds + "s" : "Request another code"}
    </button>}
  </form>;
}
