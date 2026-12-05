"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarHeart } from "lucide-react";
import { hotelToday, services } from "@/lib/hotel";
import { requestJSON, useHydrated } from "@/lib/client";

export default function EnquiryForm({ initialEvent, name, phone }) {
  const ready = useHydrated();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({});

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setStatus({});
    try {
      await requestJSON("/api/enquiries", Object.fromEntries(new FormData(form)));
      form.reset();
      setStatus({ success: "Your enquiry was sent. Our team will contact you." });
    } catch (failure) {
      setStatus({ error: failure.message });
    } finally {
      setBusy(false);
    }
  }

  return <form id="enquiry" className="panel form-stack" method="post" onSubmit={submit}>
    <div className="form-heading"><CalendarHeart size={23} /><h2>Service enquiry</h2></div>
    <div className="field-grid">
      <label>Full name<input name="name" autoComplete="name" defaultValue={name} required maxLength="100" /></label>
      <label>Phone number<input name="phone" type="tel" autoComplete="tel" defaultValue={phone ?? ""} required maxLength="22" /></label>
      <label>Hotel service<select name="eventType" defaultValue={services.some((service) => service.name === initialEvent) ? initialEvent : ""} required>
        <option value="" disabled>Choose a service</option>{services.map((service) => <option key={service.name}>{service.name}</option>)}
      </select></label>
      <label>Preferred date<input name="eventDate" type="date" min={hotelToday()} required /></label>
      <label className="wide">Tell us what you need <small>(optional)</small><textarea name="message" rows="5" maxLength="1500" /></label>
    </div>
    <button className="button button-dark form-button" disabled={!ready || busy}>{busy ? "Sending…" : "Send enquiry"}</button>
    {status.success && <p className="notice success" role="status">{status.success}</p>}
    {status.success && <Link className="text-link" href="/">Back to home</Link>}
    {status.error && <p className="notice error" role="alert">{status.error}</p>}
  </form>;
}
