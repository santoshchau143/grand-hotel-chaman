"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { requestJSON, useHydrated } from "@/lib/client";

export default function AdminLogin() {
  const router = useRouter();
  const ready = useHydrated();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await requestJSON("/api/admin/login", Object.fromEntries(new FormData(event.currentTarget)));
      router.replace("/admin/dashboard");
      router.refresh();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }

  return <form className="panel form-stack" method="post" onSubmit={submit}>
    <label>Email or mobile number<input name="identifier" autoComplete="username" autoCapitalize="none" maxLength={254} required /></label>
    <label>Password<input type="password" name="password" autoComplete="current-password" maxLength="72" required /></label>
    {error && <p className="notice error" role="alert">{error}</p>}
    <button className="button button-dark" disabled={!ready || busy}>{busy ? "Signing in…" : "Sign in"}</button>
    <Link className="text-link" href="/admin/forgot-password">Forgot password?</Link>
  </form>;
}
