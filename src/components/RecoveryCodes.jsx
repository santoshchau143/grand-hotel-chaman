"use client";

import { useState } from "react";
import { requestJSON, useHydrated } from "@/lib/client";
import PasswordField from "./PasswordField";

export default function RecoveryCodes({ endpoint = "/api/guest/recovery-codes" }) {
  const ready = useHydrated();
  const [codes, setCodes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function generate(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = new FormData(form).get("password");
    setBusy(true);
    setError("");
    try {
      const result = await requestJSON(endpoint, { password });
      form.reset();
      setCodes(result.codes);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <details className="form-stack">
    <summary className="text-link">Password backup codes</summary>
    {codes ? <>
      <p role="status">Save these codes somewhere private. Each code works once, and this is the only time they’re shown.</p>
      <ul className="form-stack" aria-label="Backup codes">
        {codes.map((code) => <li key={code}><code>{code}</code></li>)}
      </ul>
      <button type="button" className="button button-outline form-button" onClick={() => setCodes(null)}>Done</button>
    </> : <form className="form-stack" method="post" onSubmit={generate}>
      <p>Save one-time codes to reset your password through Forgot password? Creating a new set replaces your previous codes.</p>
      <PasswordField label="Current password" />
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button button-dark form-button" disabled={!ready || busy}>{busy ? "Creating codes…" : "Generate backup codes"}</button>
    </form>}
  </details>;
}
