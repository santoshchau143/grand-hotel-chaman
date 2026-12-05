"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BedDouble, CalendarDays, Users } from "lucide-react";
import { hotelToday, maxGuestsPerRoom, maxRoomsPerBooking, nextDay, nightMs, roomTypes, rupees } from "@/lib/hotel";
import { bookingDraft, requestJSON, useHydrated } from "@/lib/client";

function roomChoiceLabel({ number, type, demo }) {
  if (type !== "AC Room") return `Room ${number} · ${type}`;
  const demoNumber = demo && /^DEMO-AC(?:-(\d+))?$/.exec(number);
  return `AC Room ${demoNumber ? demoNumber[1] ?? "01" : number}`;
}

export default function BookingForm({ initialType, guest }) {
  const router = useRouter();
  const ready = useHydrated();
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState(2);
  const [type, setType] = useState(initialType);
  const [rooms, setRooms] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const today = hotelToday();
  const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / nightMs;
  const selected = rooms?.filter(({ _id }) => selectedIds.includes(_id)) ?? [];
  const capacity = selected.reduce((total, room) => total + room.capacity, 0);
  const nightlyRate = selected.reduce((total, room) => total + room.price, 0);
  const canReview = Boolean(selected.length && capacity >= guests);

  function update(setter, value) {
    setter(value);
    setRooms(null);
    setSelectedIds([]);
    setError("");
  }

  async function findRooms(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setRooms(null);
    setSelectedIds([]);
    try {
      const query = new URLSearchParams({ checkIn, checkOut });
      const result = await requestJSON("/api/rooms?" + query);
      const available = type ? result.rooms.filter((item) => item.type === type) : result.rooms;
      setRooms(available);
      if (available.length === 1) setSelectedIds([available[0]._id]);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function toggleRoom(id) {
    setSelectedIds((ids) => {
      if (ids.includes(id)) return ids.filter((selectedId) => selectedId !== id);
      return ids.length < maxRoomsPerBooking ? [...ids, id] : ids;
    });
  }

  function continueToCheckout(event) {
    event.preventDefault();
    if (!canReview) return;
    const data = new FormData(event.currentTarget);
    try {
      sessionStorage.setItem(bookingDraft(guest.id), JSON.stringify({
        checkIn, checkOut, guests, rooms: selected,
        name: data.get("name"), phone: data.get("phone"), notes: data.get("notes"),
      }));
      router.push("/checkout");
    } catch {
      setError("Your browser could not save the booking details. Check your browser settings or call reception.");
    }
  }

  return (
    <div className="booking-grid">
      <div className="form-stack">
        <form className="panel form-stack" onSubmit={findRooms}>
          <div className="form-heading"><CalendarDays size={23} /><h2>Stay details</h2></div>
          <fieldset disabled={busy} className="field-grid">
            <label>Check-in<input type="date" required min={today} value={checkIn} onChange={(e) => {
              update(setCheckIn, e.target.value);
              if (checkOut <= e.target.value) setCheckOut("");
            }} /></label>
            <label>Check-out<input type="date" required min={checkIn ? nextDay(checkIn) : nextDay(today)} value={checkOut} onChange={(e) => update(setCheckOut, e.target.value)} /></label>
            <label>Room type<select value={type} onChange={(e) => update(setType, e.target.value)}>
              <option value="">Any room type</option>{roomTypes.map((item) => <option key={item}>{item}</option>)}
            </select></label>
            <label>Total guests<input type="number" min="1" max={maxGuestsPerRoom * maxRoomsPerBooking} required value={guests} onChange={(e) => update(setGuests, e.target.value === "" ? "" : Number(e.target.value))} /></label>
          </fieldset>
          <button className="button button-dark form-button" disabled={!ready || busy}>{busy ? "Checking rooms…" : "Check availability"}</button>
          {rooms?.length === 0 && <p className="notice" role="status">No rooms are available. Try different dates or another room type.</p>}
        </form>
        {rooms?.length > 0 && <form className="panel form-stack" method="post" onSubmit={continueToCheckout}>
          <div className="form-heading"><BedDouble size={23} /><h2>Choose rooms</h2></div>
          <p className="muted" role="status">{selected.length} of {maxRoomsPerBooking} rooms selected{selected.length > 0 ? ` · Space for ${capacity} guests` : ""}</p>
          <fieldset className="choice-list">
            <legend className="sr-only">Available rooms</legend>
            {rooms.map((item) => (
              <label className="choice" key={item._id}>
                <input type="checkbox" name="rooms" value={item._id} checked={selectedIds.includes(item._id)}
                  disabled={selectedIds.length >= maxRoomsPerBooking && !selectedIds.includes(item._id)} onChange={() => toggleRoom(item._id)} />
                <span><strong>{roomChoiceLabel(item)}</strong><small>Up to {item.capacity} guests{item.demo ? " · Sample rate" : ""}</small></span>
                <span>{rupees(item.price)} / night</span>
              </label>
            ))}
          </fieldset>
          {selected.length > 0 && <>
            {!canReview && <p className="notice" role="status">The selected rooms have space for {capacity} of your {guests} guests.</p>}
            <div className="form-heading"><Users size={23} /><h2>Guest details</h2></div>
            <div className="field-grid">
              <label>Full name<input name="name" autoComplete="name" required minLength="2" maxLength="100" defaultValue={guest.name} /></label>
              <label>Phone number<input name="phone" type="tel" autoComplete="tel" required maxLength="22" placeholder="10-digit phone number" defaultValue={guest.phone ?? ""} /></label>
              <label className="wide">Special request <small>(optional)</small><textarea name="notes" rows="3" maxLength="1000" /></label>
            </div>
            <button className="button button-dark form-button" disabled={!canReview}>Review booking</button>
          </>}
        </form>}
        {error && <p className="notice error" role="alert">{error}</p>}
      </div>
      <aside className="panel stay-summary">
        <h2>Your stay</h2>
        {!selected.length && <p className="muted">Select your dates and rooms to see the total.</p>}
        {selected.length > 0 && <dl className="summary-lines">
          {selected.map((room) => <div key={room._id}><dt>{roomChoiceLabel(room)}</dt><dd>{rupees(room.price)} / night</dd></div>)}
          <div><dt>Nights</dt><dd>{nights}</dd></div>
          <div className="summary-total"><dt>Estimated total</dt><dd>{rupees(nightlyRate * nights)}</dd></div>
        </dl>}
      </aside>
    </div>
  );
}
