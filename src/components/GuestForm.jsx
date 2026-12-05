"use client";

import { useState } from "react";
import { requestJSON, useHydrated } from "@/lib/client";
import PasswordField from "./PasswordField";
import { guestPhoneMaxLength, normalizeGuestPhone } from "@/lib/guest-phone";

export default function GuestForm({ register, destination }) {
  const ready = useHydrated();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    const phone = normalizeGuestPhone(input.phone);
    if (!phone) return setError("Enter a valid Indian mobile number.");
    setBusy(true);
    setError("");
    try {
      await requestJSON(register ? "/api/guest/register" : "/api/guest/login", { ...input, phone });
      window.location.assign(destination);
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }

  return <form className="form-stack" method="post" onSubmit={submit}>
    {register && <label>Full name<input name="name" autoComplete="name" maxLength={100} required /></label>}
    <label>Mobile number <small>(India, +91)</small>
      <input name="phone" type="tel" autoComplete={register ? "tel" : "username"} maxLength={guestPhoneMaxLength}
        placeholder="+91 98765 43210" required />
    </label>
    <PasswordField autoComplete={register ? "new-password" : "current-password"} newPassword={register} hint={register} />
    {register && <PasswordField label="Confirm password" name="confirmPassword" autoComplete="new-password" newPassword />}
    {error && <p className="notice error" role="alert">{error}</p>}
    <button className="button button-dark" disabled={!ready || busy}>{busy ? "Please wait…" : register ? "Create account" : "Sign in"}</button>
  </form>;
}
