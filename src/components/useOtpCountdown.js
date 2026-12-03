"use client";

import { useEffect, useState } from "react";

export function useOtpCountdown() {
  const [deadline, setDeadline] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!deadline) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [deadline]);

  function startCountdown(duration) {
    setSeconds(duration);
    setDeadline(Date.now() + duration * 1000);
  }

  return [seconds, startCountdown];
}
