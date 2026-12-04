"use client";

import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { passwordHint, passwordMaxBytes, passwordMinLength } from "@/lib/password-policy";

export default function PasswordField({
  label = "Password", name = "password", autoComplete = "current-password", newPassword = false, hint = false,
  minLength = newPassword ? passwordMinLength : undefined, maxLength = passwordMaxBytes,
}) {
  const inputId = useId();
  const hintId = inputId + "-hint";
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return <div className="grid gap-1">
    <label htmlFor={inputId}>{label}</label>
    <div className="relative">
      <input id={inputId} name={name} type={visible ? "text" : "password"} autoComplete={autoComplete}
        className="[padding-inline-end:3rem]! [&::-ms-reveal]:hidden"
        minLength={minLength} maxLength={maxLength}
        aria-describedby={hint ? hintId : undefined} required />
      <button type="button" aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
        className="absolute inset-y-px end-px grid w-11 place-items-center rounded text-[var(--gold-deep)] hover:bg-[#f3ebdc] focus-visible:outline-offset-[-3px]"
        aria-controls={inputId} onClick={() => setVisible((shown) => !shown)}>
        <Icon size={20} aria-hidden="true" />
      </button>
    </div>
    {hint && <small id={hintId}>{passwordHint}</small>}
  </div>;
}
