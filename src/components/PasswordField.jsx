"use client";

import { useId, useState } from "react";

export default function PasswordField({
  label = "Password", name = "password", autoComplete = "current-password", newPassword = false, hint = false,
  minLength = newPassword ? 6 : undefined, maxLength = newPassword ? 12 : 72,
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
    {hint && <small id={hintId}>{typeof hint === "string" ? hint : "Use 6 to 12 characters."}</small>}
  </div>;
}
