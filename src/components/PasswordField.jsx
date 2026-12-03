"use client";

import { useId, useState } from "react";
import { passwordHint, passwordMaxBytes, passwordMinLength } from "@/lib/password-policy";

export default function PasswordField({
  label = "Password", name = "password", autoComplete = "current-password", newPassword = false, hint = false,
  minLength = newPassword ? passwordMinLength : undefined, maxLength = passwordMaxBytes,
}) {
  const inputId = useId();
  const hintId = inputId + "-hint";
  const [visible, setVisible] = useState(false);
  return <div className="password-field">
    <label htmlFor={inputId}>{label}</label>
    <div className="password-input">
      <input id={inputId} name={name} type={visible ? "text" : "password"} autoComplete={autoComplete}
        minLength={minLength} maxLength={maxLength}
        aria-describedby={hint ? hintId : undefined} required />
      <button type="button" aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
        aria-controls={inputId} onClick={() => setVisible(!visible)}>
        <span aria-hidden="true">{visible ? "🙈" : "👁️"}</span>
      </button>
    </div>
    {hint && <small id={hintId}>{passwordHint}</small>}
  </div>;
}
